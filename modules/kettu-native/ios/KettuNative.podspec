Pod::Spec.new do |s|
  s.name           = 'KettuNative'
  s.version        = '1.0.0'
  s.summary        = 'AES-GCM and raw deflate off the JavaScript engine'
  s.description    = 'AES-GCM and raw deflate off the JavaScript engine'
  s.author         = 'Kettu'
  s.homepage       = 'https://kettu.sh'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.libraries      = 'z'
  s.source_files = "**/*.swift"
  s.resources      = ["Render.bundle"]
end
