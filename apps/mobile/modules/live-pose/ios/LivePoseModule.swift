import AVFoundation
import ExpoModulesCore
import MLKit

public final class LivePoseModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LivePose")
    View(LivePoseView.self) {
      Events("onPose", "onFailure")
      Prop("sessionId") { (view: LivePoseView, id: String) in view.setSession(id) }
    }
  }
}

final class LivePoseView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate {
  let onPose = EventDispatcher()
  let onFailure = EventDispatcher()
  private let camera = AVCaptureSession()
  private lazy var preview = AVCaptureVideoPreviewLayer(session: camera)
  private let queue = DispatchQueue(label: "abhyudaya.live-pose.camera")
  private var captureId = ""
  private lazy var detector: PoseDetector = {
    let options = PoseDetectorOptions()
    options.detectorMode = .stream
    return PoseDetector.poseDetector(options: options)
  }()
  // BlazePose indices used by @khel/core for the joint angle and camera overlay.
  private let joints: [(Int, PoseLandmarkType)] = [
    (11, .leftShoulder), (12, .rightShoulder), (13, .leftElbow), (14, .rightElbow),
    (15, .leftWrist), (16, .rightWrist), (23, .leftHip), (24, .rightHip),
    (25, .leftKnee), (26, .rightKnee), (27, .leftAnkle), (28, .rightAnkle)
  ]

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    preview.videoGravity = .resizeAspect
    layer.addSublayer(preview)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
    preview.connection?.videoOrientation = .portrait
  }

  func setSession(_ id: String) { queue.async { self.captureId = id } }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    let active = window != nil
    queue.async {
      if active { self.start() }
      else if self.camera.isRunning { self.camera.stopRunning() }
    }
  }

  private func start() {
    if camera.inputs.isEmpty {
      let output = AVCaptureVideoDataOutput()
      output.alwaysDiscardsLateVideoFrames = true
      output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
      guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
        let input = try? AVCaptureDeviceInput(device: device),
        camera.canAddInput(input), camera.canAddOutput(output) else { fail(); return }
      camera.beginConfiguration()
      camera.sessionPreset = .vga640x480
      camera.addInput(input)
      camera.addOutput(output)
      output.connection(with: .video)?.videoOrientation = .portrait
      output.setSampleBufferDelegate(self, queue: queue)
      camera.commitConfiguration()
      DispatchQueue.main.async { self.setNeedsLayout() }
    }
    if !camera.isRunning { camera.startRunning() }
  }

  private func fail() {
    DispatchQueue.main.async { if self.window != nil { self.onFailure([:]) } }
  }

  func captureOutput(_ output: AVCaptureOutput, didOutput buffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard let pixels = CMSampleBufferGetImageBuffer(buffer) else { return }
    let width = Double(CVPixelBufferGetWidth(pixels)), height = Double(CVPixelBufferGetHeight(pixels))
    let image = VisionImage(buffer: buffer)
    image.orientation = .up
    do {
      let pose = try detector.results(in: image).first
      let points: [[Double]] = pose.map { person in
        joints.map { index, type in
          let p = person.landmark(ofType: type)
          return [Double(index), Double(p.position.x) / width, Double(p.position.y) / height, Double(p.inFrameLikelihood)]
        }
      } ?? []
      let payload: [String: Any] = ["sessionId": captureId, "ms": CMSampleBufferGetPresentationTimeStamp(buffer).seconds * 1000,
        "aspect": width / height, "points": points]
      DispatchQueue.main.async { if self.window != nil { self.onPose(payload) } }
    } catch { fail() }
  }
}
