# Keep the plugin class: Capacitor finds it by name at runtime, so release minification must not rename or strip it
-keep class com.nativeadscreen.** { *; }
