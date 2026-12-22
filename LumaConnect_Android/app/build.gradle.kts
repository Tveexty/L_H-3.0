plugins {
    id("com.android.application") version "8.5.0"
}

android {
    namespace = "com.lumaos.connect"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.lumaos.connect.beta"
        minSdk = 24
        targetSdk = 34
        versionCode = 205
        versionName = "2.0.5-beta"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
