#pragma once
#include <optional>
#include <string>

namespace kettu {
/// The system's asset store: kept encrypted, on this device only, and readable once it was unlocked.
std::optional<std::string> secret(const std::string& name);
void keepSecret(const std::string& name, const std::string& value);
void dropSecret(const std::string& name);
} // namespace kettu
