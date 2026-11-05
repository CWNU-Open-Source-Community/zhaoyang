import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

val publicBuild = providers.gradleProperty("publicBuild").map { it.toBoolean() }.getOrElse(false)
val xiaodingLocal = Properties().apply {
    val localFile = rootProject.file("xiaoding.local.properties")
    if (!publicBuild && localFile.isFile) localFile.inputStream().use { load(it) }
}
fun localString(name: String): String = "\"" + (xiaodingLocal.getProperty(name) ?: "").replace("\\", "\\\\").replace("\"", "\\\"") + "\""

android {
    namespace = "cn.cwnu.campus.loginverify"
    compileSdk = 36
    defaultConfig {
        applicationId = "cn.cwnu.campus.loginverify"
        minSdk = 23
        targetSdk = 36
        versionCode = 7
        versionName = "0.7"
        listOf("XIAODING_AES_KEY", "XIAODING_AES_IV", "XIAODING_CLIENT_SECRET").forEach { name ->
            buildConfigField("String", name, localString(name))
        }
        buildConfigField("boolean", "XIAODING_CONFIGURED", listOf("XIAODING_AES_KEY", "XIAODING_AES_IV", "XIAODING_CLIENT_SECRET").all { !xiaodingLocal.getProperty(it).isNullOrBlank() }.toString())
    }
    buildFeatures { compose = true; buildConfig = true }
    testOptions { unitTests.isIncludeAndroidResources = true }
    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("org.jsoup:jsoup:1.24.1")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    implementation(platform("androidx.compose:compose-bom:2026.03.00"))
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.10.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("androidx.room:room-runtime:2.8.4")
    annotationProcessor("androidx.room:room-compiler:2.8.4")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16.1")
    testImplementation("androidx.test:core:1.7.0")
}
