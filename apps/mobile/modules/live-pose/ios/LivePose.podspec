Pod::Spec.new do |s|
  s.name = 'LivePose'
  s.version = '1.0.0'
  s.summary = 'On-device live rep camera for Abhyudaya'
  s.description = s.summary
  s.license = 'Private'
  s.author = 'Abhyudaya'
  s.homepage = 'https://github.com/namanhere23/Abhyudaya'
  s.source = { :git => s.homepage }
  s.platform = :ios, '16.4'
  s.static_framework = true
  s.source_files = '**/*.swift'
  s.dependency 'ExpoModulesCore'
  s.dependency 'GoogleMLKit/PoseDetection', '8.0.0'
end
