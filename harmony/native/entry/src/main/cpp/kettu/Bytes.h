#pragma once
#include <jsi/jsi.h>
#include <cstdint>
#include <memory>
#include <stdexcept>
#include <vector>

namespace kettu {
namespace jsi = facebook::jsi;
using Bytes = std::vector<uint8_t>;

/// What a Uint8Array points at; only good for as long as the call that passed it.
struct View {
  uint8_t* data;
  size_t size;
};

inline View view(jsi::Runtime& rt, const jsi::Value& value) {
  auto array = value.asObject(rt);
  auto buffer = array.getProperty(rt, "buffer").asObject(rt).getArrayBuffer(rt);
  auto at = static_cast<size_t>(array.getProperty(rt, "byteOffset").asNumber());
  auto size = static_cast<size_t>(array.getProperty(rt, "byteLength").asNumber());
  if (at + size > buffer.size(rt)) throw jsi::JSError(rt, "The bytes lie outside of their buffer");
  return {buffer.data(rt) + at, size};
}

class Held : public jsi::MutableBuffer {
 public:
  explicit Held(Bytes bytes) : bytes(std::move(bytes)) {}
  size_t size() const override { return bytes.size(); }
  uint8_t* data() override { return bytes.data(); }

 private:
  Bytes bytes;
};

/// A Uint8Array that takes the bytes over without copying them.
inline jsi::Value toArray(jsi::Runtime& rt, Bytes bytes) {
  auto buffer = jsi::ArrayBuffer(rt, std::make_shared<Held>(std::move(bytes)));
  return rt.global().getPropertyAsFunction(rt, "Uint8Array").callAsConstructor(rt, std::move(buffer));
}
} // namespace kettu
