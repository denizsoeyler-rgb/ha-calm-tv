plugins {
    id("com.android.application")
}

android {
    namespace = "io.github.neocarlos.hacalmtv"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.neocarlos.hacalmtv"
        minSdk = 30 // Android 11: Fire TV (Fire OS 8) as well as Android TV / Google TV
        targetSdk = 35
        versionCode = 3
        versionName = "0.3.0"
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}
