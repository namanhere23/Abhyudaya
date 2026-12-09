package expo.modules.livepose

import android.content.Context
import android.util.Size
import android.view.ViewGroup
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class LivePoseModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LivePose")
    View(LivePoseView::class) {
      Events("onPose", "onFailure")
      Prop("sessionId") { view: LivePoseView, id: String -> view.sessionId = id }
    }
  }
}

class LivePoseView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  val onPose by EventDispatcher()
  val onFailure by EventDispatcher()
  var sessionId = ""
  private val main = ContextCompat.getMainExecutor(context)
  private val previewView = PreviewView(context).apply {
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    scaleType = PreviewView.ScaleType.FIT_CENTER
  }
  private var generation = 0
  private var provider: ProcessCameraProvider? = null
  private var analysis: ImageAnalysis? = null
  private var preview: Preview? = null
  private var detector: com.google.mlkit.vision.pose.PoseDetector? = null

  init { addView(previewView, ViewGroup.LayoutParams(-1, -1)) }
  override val shouldUseAndroidLayout = true

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val mount = ++generation
    val future = ProcessCameraProvider.getInstance(context)
    future.addListener({
      if (mount != generation) return@addListener
      try {
        val camera = future.get()
        val owner = appContext.currentActivity as? LifecycleOwner ?: error("No camera lifecycle")
        val resolution = ResolutionSelector.Builder()
          .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
          .setResolutionStrategy(ResolutionStrategy(Size(640, 480),
            ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build()
        val stream = ImageAnalysis.Builder().setResolutionSelector(resolution)
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        val finder = Preview.Builder().setResolutionSelector(resolution).build()
        detector = PoseDetection.getClient(PoseDetectorOptions.Builder()
          .setDetectorMode(PoseDetectorOptions.STREAM_MODE).build())
        stream.setAnalyzer(main) { frame -> analyse(frame, mount) }
        finder.setSurfaceProvider(previewView.surfaceProvider)
        provider = camera
        analysis = stream
        preview = finder
        camera.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, finder, stream)
      } catch (_: Exception) { onFailure(emptyMap<String, Any>()) }
    }, main)
  }

  @androidx.annotation.OptIn(ExperimentalGetImage::class)
  private fun analyse(frame: ImageProxy, mount: Int) {
    val image = frame.image
    val engine = detector
    if (image == null || engine == null || mount != generation) { frame.close(); return }
    val rotation = frame.imageInfo.rotationDegrees
    val width = if (rotation % 180 == 0) frame.width else frame.height
    val height = if (rotation % 180 == 0) frame.height else frame.width
    val timestamp = frame.imageInfo.timestamp / 1_000_000.0
    val capture = sessionId
    try {
      engine.process(InputImage.fromMediaImage(image, rotation)).addOnSuccessListener(main) { pose ->
        if (mount == generation) {
          val points = pose.allPoseLandmarks.map { p ->
            listOf(p.landmarkType.toDouble(), p.position.x.toDouble() / width,
              p.position.y.toDouble() / height, p.inFrameLikelihood.toDouble())
          }
          onPose(mapOf("sessionId" to capture, "ms" to timestamp, "aspect" to width.toDouble() / height,
            "points" to points))
        }
      }.addOnFailureListener(main) { if (mount == generation) onFailure(emptyMap<String, Any>()) }
        .addOnCompleteListener { frame.close() }
    } catch (_: Exception) { frame.close(); if (mount == generation) onFailure(emptyMap<String, Any>()) }
  }

  override fun onDetachedFromWindow() {
    generation++
    analysis?.clearAnalyzer()
    analysis?.let { provider?.unbind(it) }
    preview?.let { provider?.unbind(it) }
    detector?.close()
    detector = null
    super.onDetachedFromWindow()
  }
}
