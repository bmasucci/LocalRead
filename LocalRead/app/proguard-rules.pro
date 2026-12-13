# Keep kotlinx.serialization serializers for WebView highlight bridge descriptors
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.localread.app.ui.**$$serializer { *; }
-keepclassmembers class com.localread.app.ui.** {
    *** Companion;
}

# Keep WebView JavaScript bridge methods
-keepclassmembers class com.localread.app.ui.ReaderJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
