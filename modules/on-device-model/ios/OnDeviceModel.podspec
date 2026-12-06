Pod::Spec.new do |s|
  s.name           = 'OnDeviceModel'
  s.version        = '1.0.0'
  s.summary        = "Apple's on-device foundation model (Apple Intelligence)"
  s.description    = "Apple's on-device foundation model (Apple Intelligence)"
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  # FoundationModels only exists on iOS 26+; weak-link so the app still launches on 17-25
  s.weak_frameworks = 'FoundationModels'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
