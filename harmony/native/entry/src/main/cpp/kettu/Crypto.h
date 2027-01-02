#pragma once
#include "Bytes.h"

namespace kettu {
/// Fills the bytes from the system's own random source.
void random(View room);
/// AES-256-GCM; a sealed message is the ciphertext and its tag.
Bytes seal(View key, View nonce, View ad, View plain);
Bytes open(View key, View nonce, View ad, View sealed);
} // namespace kettu
