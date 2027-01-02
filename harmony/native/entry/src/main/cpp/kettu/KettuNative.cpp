#include "KettuNative.h"
#include "Crypto.h"
#include "Secrets.h"
#include "Zip.h"

namespace kettu {
namespace react = facebook::react;

namespace {
KettuNative& self(react::TurboModule& module) {
  return static_cast<KettuNative&>(module);
}

/// JavaScript sees a failure as an Error with its text.
template <typename Call>
jsi::Value guarded(jsi::Runtime& rt, Call call) {
  try {
    return call();
  } catch (const jsi::JSIException&) {
    throw;
  } catch (const std::exception& error) {
    throw jsi::JSError(rt, error.what());
  }
}
} // namespace

#define CALL(name, count, ...)                                                                                  \
  methodMap_[name] = MethodMetadata{                                                                             \
      count, [](jsi::Runtime& rt, react::TurboModule& module, const jsi::Value* args, size_t given) -> jsi::Value { \
        if (given < size_t(count)) throw jsi::JSError(rt, name " needs more arguments");                               \
        return guarded(rt, [&]() -> jsi::Value __VA_ARGS__);                                                     \
      }}

KettuNative::KettuNative(std::shared_ptr<react::CallInvoker> js) : react::TurboModule(NAME, std::move(js)) {
  CALL("random", 1, {
    random(view(rt, args[0]));
    return jsi::Value::undefined();
  });
  CALL("seal", 4, { return toArray(rt, seal(view(rt, args[0]), view(rt, args[1]), view(rt, args[2]), view(rt, args[3]))); });
  CALL("open", 4, { return toArray(rt, open(view(rt, args[0]), view(rt, args[1]), view(rt, args[2]), view(rt, args[3]))); });
  CALL("deflate", 1, { return toArray(rt, deflate(view(rt, args[0]))); });
  CALL("inflate", 2, {
    auto out = inflate(view(rt, args[0]), static_cast<size_t>(args[1].asNumber()));
    return out ? toArray(rt, std::move(*out)) : jsi::Value::null();
  });
  CALL("painter", 0, { return jsi::Value::null(); });

  CALL("secret", 1, {
    auto value = secret(args[0].asString(rt).utf8(rt));
    return value ? jsi::Value(jsi::String::createFromUtf8(rt, *value)) : jsi::Value::null();
  });
  CALL("keepSecret", 2, {
    keepSecret(args[0].asString(rt).utf8(rt), args[1].asString(rt).utf8(rt));
    return jsi::Value::undefined();
  });
  CALL("dropSecret", 1, {
    dropSecret(args[0].asString(rt).utf8(rt));
    return jsi::Value::undefined();
  });

  CALL("addListener", 2, {
    self(module).listener = std::make_shared<jsi::Function>(args[1].asObject(rt).asFunction(rt));
    return jsi::Value::undefined();
  });
  CALL("tcpOpen", 3, {
    int id = static_cast<int>(args[0].asNumber());
    int port = static_cast<int>(args[2].asNumber());
    if (port < 1 || port > 65535) return false;
    auto weak = self(module).weak_from_this();
    auto made = std::make_shared<Tcp>(args[1].asString(rt).utf8(rt), port, [weak, id](const char* event) {
      if (auto alive = weak.lock()) alive->tell(id, event);
    });
    {
      std::lock_guard guard(self(module).lock);
      self(module).sockets[id] = made;
    }
    made->start();
    return true;
  });
  CALL("tcpSend", 2, {
    if (auto socket = self(module).socket(args[0])) socket->send(view(rt, args[1]));
    return jsi::Value::undefined();
  });
  CALL("tcpTake", 1, {
    auto socket = self(module).socket(args[0]);
    return toArray(rt, socket ? socket->take() : Bytes());
  });
  CALL("tcpBuffered", 1, {
    auto socket = self(module).socket(args[0]);
    return static_cast<double>(socket ? socket->buffered() : 0);
  });
  CALL("tcpClose", 1, {
    if (auto socket = self(module).socket(args[0])) socket->end();
    return jsi::Value::undefined();
  });
}

KettuNative::~KettuNative() {
  for (auto& [id, socket] : sockets) socket->end();
}

std::shared_ptr<Tcp> KettuNative::socket(const jsi::Value& id) {
  std::lock_guard guard(lock);
  auto found = sockets.find(static_cast<int>(id.asNumber()));
  return found == sockets.end() ? nullptr : found->second;
}

void KettuNative::tell(int id, const char* event) {
  auto weak = weak_from_this();
  jsInvoker_->invokeAsync([weak, id, event](jsi::Runtime& rt) {
    auto alive = weak.lock();
    if (!alive) return;
    if (std::string_view(event) == "closed") {
      std::lock_guard guard(alive->lock);
      alive->sockets.erase(id);
    }
    if (!alive->listener) return;
    jsi::Object said(rt);
    said.setProperty(rt, "id", id);
    said.setProperty(rt, "event", jsi::String::createFromAscii(rt, event));
    alive->listener->call(rt, said);
  });
}

namespace {
class Factory : public rnoh::TurboModuleFactoryDelegate {
 public:
  SharedTurboModule createTurboModule(Context ctx, const std::string& name) const override {
    return name == KettuNative::NAME ? std::make_shared<KettuNative>(ctx.jsInvoker) : nullptr;
  }
};
} // namespace

std::unique_ptr<rnoh::TurboModuleFactoryDelegate> KettuPackage::createTurboModuleFactoryDelegate() {
  return std::make_unique<Factory>();
}
} // namespace kettu
