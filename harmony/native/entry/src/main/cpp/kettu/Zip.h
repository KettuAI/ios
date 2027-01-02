#pragma once
#include <optional>
#include "Bytes.h"

namespace kettu {
/// Raw deflate, without a header.
Bytes deflate(View body);
/// Nothing as soon as the output passes `limit` bytes.
std::optional<Bytes> inflate(View body, size_t limit);
} // namespace kettu
