#include "Crypto.h"
#include <CryptoArchitectureKit/crypto_architecture_kit.h>
#include <sys/random.h>
#include <cerrno>

namespace kettu {
namespace {
constexpr size_t TAG = 16;

void check(OH_Crypto_ErrCode code, const char* what) {
  if (code != CRYPTO_SUCCESS) throw std::runtime_error(what);
}

template <typename T, void (*Free)(T*)>
struct Own {
  T* it = nullptr;
  ~Own() {
    if (it) Free(it);
  }
};

Crypto_DataBlob blob(View bytes) {
  return {bytes.data, bytes.size};
}

void append(Bytes& out, Crypto_DataBlob& part) {
  out.insert(out.end(), part.data, part.data + part.len);
  OH_Crypto_FreeDataBlob(&part);
}

struct Cipher {
  Own<OH_CryptoSymKeyGenerator, OH_CryptoSymKeyGenerator_Destroy> generator;
  Own<OH_CryptoSymKey, OH_CryptoSymKey_Destroy> key;
  Own<OH_CryptoSymCipherParams, OH_CryptoSymCipherParams_Destroy> params;
  Own<OH_CryptoSymCipher, OH_CryptoSymCipher_Destroy> cipher;

  Cipher(Crypto_CipherMode mode, View raw, View nonce, View ad, View tag) {
    auto keyBytes = blob(raw), iv = blob(nonce), aad = blob(ad), authTag = blob(tag);
    check(OH_CryptoSymKeyGenerator_Create("AES256", &generator.it), "AES did not start");
    check(OH_CryptoSymKeyGenerator_Convert(generator.it, &keyBytes, &key.it), "The key is not an AES-256 key");
    check(OH_CryptoSymCipherParams_Create(&params.it), "AES did not start");
    check(OH_CryptoSymCipherParams_SetParam(params.it, CRYPTO_IV_DATABLOB, &iv), "The nonce was refused");
    if (ad.size) check(OH_CryptoSymCipherParams_SetParam(params.it, CRYPTO_AAD_DATABLOB, &aad), "The extra data was refused");
    check(OH_CryptoSymCipherParams_SetParam(params.it, CRYPTO_TAG_DATABLOB, &authTag), "The tag was refused");
    check(OH_CryptoSymCipher_Create("AES256|GCM|NoPadding", &cipher.it), "AES did not start");
    check(OH_CryptoSymCipher_Init(cipher.it, mode, key.it, params.it), "AES did not start");
  }

  /// The system authenticates the extra data only once it was given a message, even an empty one.
  void update(View in, Bytes& out) {
    auto from = blob(in);
    Crypto_DataBlob part{};
    check(OH_CryptoSymCipher_Update(cipher.it, &from, &part), "AES could not go through the message");
    append(out, part);
  }
};
} // namespace

void random(View room) {
  while (room.size) {
    auto got = getrandom(room.data, room.size, 0);
    if (got < 0 && errno == EINTR) continue;
    if (got <= 0) throw std::runtime_error("The system gave no random bytes");
    room.data += got;
    room.size -= got;
  }
}

Bytes seal(View key, View nonce, View ad, View plain) {
  uint8_t room[TAG] = {};
  Cipher aes(CRYPTO_ENCRYPT_MODE, key, nonce, ad, {room, TAG});
  Bytes out;
  out.reserve(plain.size + TAG);
  aes.update(plain, out);
  Crypto_DataBlob tag{};
  check(OH_CryptoSymCipher_Final(aes.cipher.it, nullptr, &tag), "AES could not seal the message");
  append(out, tag);
  return out;
}

Bytes open(View key, View nonce, View ad, View sealed) {
  if (sealed.size < TAG) throw std::runtime_error("The message is too short");
  size_t size = sealed.size - TAG;
  Cipher aes(CRYPTO_DECRYPT_MODE, key, nonce, ad, {sealed.data + size, TAG});
  Bytes out;
  out.reserve(size);
  aes.update({sealed.data, size}, out);
  Crypto_DataBlob rest{};
  // Nothing of the message may be used before this has checked the tag.
  check(OH_CryptoSymCipher_Final(aes.cipher.it, nullptr, &rest), "The message is not authentic");
  append(out, rest);
  return out;
}
} // namespace kettu
