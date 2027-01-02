#pragma once
#include <mutex>
#include <unordered_map>
#include "RNOH/Package.h"
#include "Tcp.h"

namespace kettu {
/// The same calls as modules/kettu-native has on iOS and Android.
class KettuNative : public facebook::react::TurboModule, public std::enable_shared_from_this<KettuNative> {
 public:
  static constexpr auto NAME = "KettuNative";
  explicit KettuNative(std::shared_ptr<facebook::react::CallInvoker> js);
  ~KettuNative() override;

 private:
  std::shared_ptr<Tcp> socket(const jsi::Value& id);
  void tell(int id, const char* event);

  std::shared_ptr<jsi::Function> listener;
  std::mutex lock;
  std::unordered_map<int, std::shared_ptr<Tcp>> sockets;
};

class KettuPackage : public rnoh::Package {
 public:
  using Package::Package;
  std::unique_ptr<rnoh::TurboModuleFactoryDelegate> createTurboModuleFactoryDelegate() override;
};
} // namespace kettu
