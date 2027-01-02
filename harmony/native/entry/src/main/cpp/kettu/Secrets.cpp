#include "Secrets.h"
#include <asset/asset_api.h>
#include <stdexcept>

namespace kettu {
namespace {
Asset_Attr text(uint32_t tag, const std::string& value) {
  Asset_Attr attr{.tag = tag};
  attr.value.blob = {static_cast<uint32_t>(value.size()), reinterpret_cast<uint8_t*>(const_cast<char*>(value.data()))};
  return attr;
}

Asset_Attr number(uint32_t tag, uint32_t value) {
  Asset_Attr attr{.tag = tag};
  attr.value.u32 = value;
  return attr;
}

void check(int32_t code, const char* what) {
  if (code != ASSET_SUCCESS) throw std::runtime_error(std::string(what) + " (" + std::to_string(code) + ")");
}
} // namespace

std::optional<std::string> secret(const std::string& name) {
  Asset_Attr query[] = {text(ASSET_TAG_ALIAS, name), number(ASSET_TAG_RETURN_TYPE, ASSET_RETURN_ALL)};
  Asset_ResultSet found{};
  auto code = OH_Asset_Query(query, 2, &found);
  if (code == ASSET_NOT_FOUND) return std::nullopt;
  check(code, "The key store could not be read");
  std::optional<std::string> value;
  if (found.count) {
    auto* attr = OH_Asset_ParseAttr(found.results, ASSET_TAG_SECRET);
    if (attr) value = std::string(reinterpret_cast<char*>(attr->value.blob.data), attr->value.blob.size);
  }
  OH_Asset_FreeResultSet(&found);
  return value;
}

void keepSecret(const std::string& name, const std::string& value) {
  Asset_Attr attrs[] = {
      text(ASSET_TAG_ALIAS, name),
      text(ASSET_TAG_SECRET, value),
      number(ASSET_TAG_ACCESSIBILITY, ASSET_ACCESSIBILITY_DEVICE_FIRST_UNLOCKED),
      number(ASSET_TAG_SYNC_TYPE, ASSET_SYNC_TYPE_NEVER),
      number(ASSET_TAG_CONFLICT_RESOLUTION, ASSET_CONFLICT_OVERWRITE),
  };
  check(OH_Asset_Add(attrs, 5), "The key store could not be written");
}

void dropSecret(const std::string& name) {
  Asset_Attr query[] = {text(ASSET_TAG_ALIAS, name)};
  auto code = OH_Asset_Remove(query, 1);
  if (code != ASSET_NOT_FOUND) check(code, "The key store could not be written");
}
} // namespace kettu
