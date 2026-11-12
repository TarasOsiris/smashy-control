plugins {
    kotlin("jvm") version "2.4.21"
    application
}
repositories { mavenCentral() }
val ktorVersion = "3.6.1"
dependencies {
    implementation("io.ktor:ktor-server-netty-jvm:$ktorVersion")
    implementation("io.ktor:ktor-server-compression-jvm:$ktorVersion")
    implementation("io.ktor:ktor-client-cio-jvm:$ktorVersion")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("org.xerial:sqlite-jdbc:3.54.1.0")
    implementation("ch.qos.logback:logback-classic:1.5.32")
    testImplementation(kotlin("test"))
    testImplementation("io.ktor:ktor-server-test-host-jvm:$ktorVersion")
    testImplementation("io.ktor:ktor-client-mock-jvm:$ktorVersion")
    testImplementation("org.junit.jupiter:junit-jupiter:5.14.1")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}
kotlin { jvmToolchain(21) }
application { mainClass.set("com.smashy.admin.MainKt") }
tasks.test { useJUnitPlatform() }

tasks.register<JavaExec>("liveIntegrationCheck") {
    group = "verification"
    description = "Read-only project and bot checks through an isolated owner account and the live integrations"
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.smashy.admin.LiveIntegrationCheckKt")
}
