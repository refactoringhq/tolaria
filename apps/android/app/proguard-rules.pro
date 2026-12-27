-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keep class md.tolaria.android.model.** { *; }
-keep class * extends org.eclipse.jgit.nls.TranslationBundle { *; }
-keep class org.eclipse.jgit.internal.JGitText { *; }
-keep class org.eclipse.jgit.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-dontwarn org.eclipse.jgit.**
-dontwarn org.slf4j.**
-dontwarn javax.naming.**
-dontwarn org.ietf.jgss.**
-dontwarn java.lang.management.**
