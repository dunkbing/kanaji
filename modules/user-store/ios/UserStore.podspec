Pod::Spec.new do |s|
  s.name           = 'UserStore'
  s.version        = '1.0.0'
  s.summary        = 'User data stored with SwiftData, synced through CloudKit'
  s.description    = 'User data stored with SwiftData, synced through CloudKit'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
