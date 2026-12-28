export const ANDROID_MANIFEST_XML = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Izin Jaringan, Wi-Fi, Notifikasi & Foreground Service -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />

    <!-- Wajib untuk membaca NetworkStatsManager (Total Kuota) -->
    <uses-permission
        android:name="android.permission.PACKAGE_USAGE_STATS"
        tools:ignore="ProtectedPermissions" />

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.HotspotMonitorPro"
        android:usesCleartextTraffic="true">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:exported="true"
            android:screenOrientation="portrait">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <!-- Foreground Service Proxy Lokal HTTP/HTTPS untuk Pelacakan Per-IP -->
        <service
            android:name=".LocalProxyService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="local_hotspot_http_proxy_traffic_monitor" />
        </service>
    </application>
</manifest>`;

export const LOCAL_PROXY_SERVICE_KT = `package com.hotspot.monitor.nonroot

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

class LocalProxyService : Service() {

    companion object {
        const val PROXY_PORT = 8080
        const val CHANNEL_ID = "hotspot_proxy_channel"
        const val NOTIFICATION_ID = 101
        const val ACTION_START = "com.hotspot.monitor.nonroot.ACTION_START"
        const val ACTION_STOP = "com.hotspot.monitor.nonroot.ACTION_STOP"

        val isServiceRunning = AtomicBoolean(false)

        // Penyimpanan thread-safe untuk total byte & waktu aktif per IP klien
        val clientRxBytes = ConcurrentHashMap<String, AtomicLong>()
        val clientTxBytes = ConcurrentHashMap<String, AtomicLong>()
        val proxyActiveClients = ConcurrentHashMap<String, Long>()

        fun resetAllStats() {
            clientRxBytes.clear()
            clientTxBytes.clear()
            proxyActiveClients.clear()
        }
    }

    private var serverSocket: ServerSocket? = null
    private val executor = Executors.newCachedThreadPool()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopProxyServer()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        startForegroundCompat()

        if (isServiceRunning.compareAndSet(false, true)) {
            executor.execute { runProxyServer() }
        }
        return START_STICKY
    }

    private fun startForegroundCompat() {
        createNotificationChannel()
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Hotspot Per-Device Traffic Proxy",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Menjaga layanan penghitung trafik proxy hotspot tetap aktif."
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java)
        val pendingOpen = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(this, LocalProxyService::class.java).apply {
            action = ACTION_STOP
        }
        val pendingStop = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Hotspot Monitor Pro Aktif")
            .setContentText("Proxy per-perangkat berjalan di port $PROXY_PORT")
            .setSmallIcon(android.R.drawable.stat_sys_wifi)
            .setContentIntent(pendingOpen)
            .addAction(0, "Stop", pendingStop)
            .setOngoing(true)
            .setSilent(true)
            .build()
    }

    private fun runProxyServer() {
        try {
            val socket = ServerSocket().apply {
                reuseAddress = true
                bind(InetSocketAddress("0.0.0.0", PROXY_PORT), 64)
            }
            serverSocket = socket

            while (isServiceRunning.get()) {
                val clientSocket = socket.accept()
                executor.execute { handleClientConnection(clientSocket) }
            }
        } catch (_: Exception) {
            // Socket ditutup saat service dihentikan
        } finally {
            isServiceRunning.set(false)
            try {
                serverSocket?.close()
            } catch (_: Exception) {
            }
            serverSocket = null
        }
    }

    private fun readHttpHeader(input: InputStream): Pair<ByteArray, ByteArray>? {
        val headerOut = ByteArrayOutputStream()
        val temp = ByteArray(1024)
        var total = 0
        val maxHeaderSize = 64 * 1024

        while (total < maxHeaderSize) {
            val n = input.read(temp)
            if (n <= 0) break
            headerOut.write(temp, 0, n)
            total += n

            val bytes = headerOut.toByteArray()
            val endIndex = findHeaderEnd(bytes)
            if (endIndex != -1) {
                val headerBytes = bytes.copyOfRange(0, endIndex)
                val leftoverBytes = bytes.copyOfRange(endIndex, bytes.size)
                return headerBytes to leftoverBytes
            }
        }
        return null
    }

    private fun findHeaderEnd(data: ByteArray): Int {
        for (i in 0..data.size - 4) {
            if (
                data[i] == '\\r'.code.toByte() &&
                data[i + 1] == '\\n'.code.toByte() &&
                data[i + 2] == '\\r'.code.toByte() &&
                data[i + 3] == '\\n'.code.toByte()
            ) {
                return i + 4
            }
        }
        return -1
    }

    private fun handleClientConnection(client: Socket) {
        val clientIp = (client.inetAddress?.hostAddress ?: "unknown").removePrefix("::ffff:")
        proxyActiveClients[clientIp] = System.currentTimeMillis()
        val rxCounter = clientRxBytes.getOrPut(clientIp) { AtomicLong(0) }
        val txCounter = clientTxBytes.getOrPut(clientIp) { AtomicLong(0) }

        var remote: Socket? = null
        try {
            client.soTimeout = 30000
            client.tcpNoDelay = true

            val clientIn = client.getInputStream()
            val clientOut = client.getOutputStream()

            val headerPair = readHttpHeader(clientIn) ?: return
            val headerBytes = headerPair.first
            val leftoverBytes = headerPair.second

            txCounter.addAndGet((headerBytes.size + leftoverBytes.size).toLong())
            proxyActiveClients[clientIp] = System.currentTimeMillis()

            val headerText = String(headerBytes, Charsets.ISO_8859_1)
            val lines = headerText.split("\\r\\n")
            val requestLine = lines.firstOrNull()?.trim() ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 3) return

            val method = parts[0]
            val rawTarget = parts[1]
            val httpVersion = parts[2]

            if (method.equals("CONNECT", ignoreCase = true)) {
                val (host, port) = parseHostPort(rawTarget, 443)
                remote = Socket().apply {
                    tcpNoDelay = true
                    soTimeout = 30000
                    connect(InetSocketAddress(host, port), 10000)
                }

                val okResponse = "HTTP/1.1 200 Connection Established\\r\\n\\r\\n"
                    .toByteArray(Charsets.ISO_8859_1)
                clientOut.write(okResponse)
                clientOut.flush()
                rxCounter.addAndGet(okResponse.size.toLong())

                if (leftoverBytes.isNotEmpty()) {
                    remote.getOutputStream().write(leftoverBytes)
                    remote.getOutputStream().flush()
                }

                relayBidirectional(client, remote, clientIp, rxCounter, txCounter)
            } else {
                // HTTP biasa: dukung absolute URL (http://host/path) -> origin-form (/path)
                val uri = try {
                    URI(rawTarget)
                } catch (_: Exception) {
                    null
                }

                val hostHeader = lines
                    .drop(1)
                    .firstOrNull { it.startsWith("Host:", ignoreCase = true) }
                    ?.substringAfter(":")
                    ?.trim()

                val targetHost = uri?.host ?: hostHeader?.let { parseHostPort(it, 80).first } ?: return
                val targetPort = when {
                    uri != null && uri.port > 0 -> uri.port
                    hostHeader != null -> parseHostPort(hostHeader, 80).second
                    else -> 80
                }

                val pathAndQuery = if (uri != null && uri.scheme != null) {
                    val rawPath = uri.rawPath.takeUnless { it.isNullOrEmpty() } ?: "/"
                    if (!uri.rawQuery.isNullOrEmpty()) "$rawPath?\${uri.rawQuery}" else rawPath
                } else {
                    rawTarget
                }

                val rebuiltHeaders = buildString {
                    append("$method $pathAndQuery $httpVersion\\r\\n")
                    for (line in lines.drop(1)) {
                        if (line.isEmpty()) continue
                        if (line.startsWith("Proxy-Connection:", ignoreCase = true)) continue
                        if (line.startsWith("Proxy-Authorization:", ignoreCase = true)) continue
                        append(line).append("\\r\\n")
                    }
                    append("\\r\\n")
                }.toByteArray(Charsets.ISO_8859_1)

                remote = Socket().apply {
                    tcpNoDelay = true
                    soTimeout = 30000
                    connect(InetSocketAddress(targetHost, targetPort), 10000)
                }

                val remoteOut = remote.getOutputStream()
                remoteOut.write(rebuiltHeaders)
                if (leftoverBytes.isNotEmpty()) {
                    remoteOut.write(leftoverBytes)
                }
                remoteOut.flush()

                relayBidirectional(client, remote, clientIp, rxCounter, txCounter)
            }
        } catch (_: Exception) {
            // Koneksi terputus / timeout dari klien atau server tujuan
        } finally {
            try {
                remote?.close()
            } catch (_: Exception) {
            }
            try {
                client.close()
            } catch (_: Exception) {
            }
        }
    }

    private fun parseHostPort(authority: String, defaultPort: Int): Pair<String, Int> {
        val cleaned = authority.trim()
        return if (cleaned.startsWith("[")) {
            val endBracket = cleaned.indexOf(']')
            if (endBracket == -1) {
                cleaned to defaultPort
            } else {
                val host = cleaned.substring(1, endBracket)
                val portPart = cleaned.substring(endBracket + 1)
                val port = if (portPart.startsWith(":")) {
                    portPart.substring(1).toIntOrNull() ?: defaultPort
                } else {
                    defaultPort
                }
                host to port
            }
        } else {
            val lastColon = cleaned.lastIndexOf(':')
            if (lastColon != -1) {
                val host = cleaned.substring(0, lastColon)
                val port = cleaned.substring(lastColon + 1).toIntOrNull() ?: defaultPort
                host to port
            } else {
                cleaned to defaultPort
            }
        }
    }

    private fun relayBidirectional(
        client: Socket,
        remote: Socket,
        clientIp: String,
        rxCounter: AtomicLong,
        txCounter: AtomicLong
    ) {
        val upTask = executor.submit {
            pipeStream(client.getInputStream(), remote.getOutputStream(), clientIp, txCounter)
            try {
                remote.shutdownOutput()
            } catch (_: Exception) {
            }
        }
        val downTask = executor.submit {
            pipeStream(remote.getInputStream(), client.getOutputStream(), clientIp, rxCounter)
            try {
                client.shutdownOutput()
            } catch (_: Exception) {
            }
        }

        try {
            upTask.get()
        } catch (_: Exception) {
        }
        try {
            downTask.get()
        } catch (_: Exception) {
        }
    }

    private fun pipeStream(
        input: InputStream,
        output: OutputStream,
        clientIp: String,
        counter: AtomicLong
    ) {
        val buffer = ByteArray(16384)
        try {
            while (isServiceRunning.get()) {
                val n = input.read(buffer)
                if (n == -1) break
                output.write(buffer, 0, n)
                output.flush()
                counter.addAndGet(n.toLong())
                proxyActiveClients[clientIp] = System.currentTimeMillis()
            }
        } catch (_: Exception) {
        }
    }

    private fun stopProxyServer() {
        isServiceRunning.set(false)
        try {
            serverSocket?.close()
        } catch (_: Exception) {
        }
        serverSocket = null
    }

    override fun onDestroy() {
        stopProxyServer()
        executor.shutdownNow()
        super.onDestroy()
    }
}`;

export const MAIN_ACTIVITY_KT = `package com.hotspot.monitor.nonroot

import android.Manifest
import android.annotation.SuppressLint
import android.app.AppOpsManager
import android.app.usage.NetworkStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.TrafficStats
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.Inet4Address
import java.net.NetworkInterface

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        startLocalProxyService()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Minta izin notifikasi di Android 13+ agar notifikasi foreground service tampil
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                startLocalProxyService()
            }
        } else {
            startLocalProxyService()
        }

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            webViewClient = WebViewClient()
            webChromeClient = WebChromeClient()
            addJavascriptInterface(HotspotBridge(this@MainActivity), "AndroidHotspot")
            loadUrl("file:///android_asset/index.html")
        }
        setContentView(webView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun startLocalProxyService() {
        val serviceIntent = Intent(this, LocalProxyService::class.java).apply {
            action = LocalProxyService.ACTION_START
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent)
        } else {
            startService(serviceIntent)
        }
    }

    private fun stopLocalProxyService() {
        val serviceIntent = Intent(this, LocalProxyService::class.java).apply {
            action = LocalProxyService.ACTION_STOP
        }
        startService(serviceIntent)
    }

    private fun hasUsageStatsPermission(): Boolean {
        val appOps = getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    private fun detectHotspotGateway(): Triple<String, String, Boolean> {
        val hotspotInterfacePrefixes = listOf(
            "ap", "swlan", "softap", "wlan1", "wlan2", "rndis", "usb", "bt-pan"
        )
        var fallbackCandidate: Pair<String, String>? = null

        try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val iface = interfaces.nextElement()
                if (!iface.isUp || iface.isLoopback) continue

                val name = iface.name.lowercase()
                val addresses = iface.inetAddresses
                while (addresses.hasMoreElements()) {
                    val addr = addresses.nextElement()
                    if (addr is Inet4Address && !addr.isLoopbackAddress) {
                        val ip = addr.hostAddress ?: continue
                        val isLikelyTether = hotspotInterfacePrefixes.any { name.startsWith(it) }
                        if (isLikelyTether) {
                            return Triple(ip, iface.name, true)
                        }
                        if (ip.startsWith("192.168.43.") || ip.startsWith("192.168.137.") || ip.startsWith("192.168.173.")) {
                            return Triple(ip, iface.name, true)
                        }
                        if (ip.startsWith("192.168.") && fallbackCandidate == null) {
                            fallbackCandidate = ip to iface.name
                        }
                    }
                }
            }
        } catch (_: Exception) {
        }

        return if (fallbackCandidate != null) {
            Triple(fallbackCandidate.first, fallbackCandidate.second, false)
        } else {
            Triple("192.168.43.1", "hotspot", false)
        }
    }

    private fun readArpEntries(): Map<String, Pair<String, String>> {
        val map = LinkedHashMap<String, Pair<String, String>>()

        // 1. Coba 'ip neigh'
        try {
            val process = Runtime.getRuntime().exec("ip neigh")
            BufferedReader(InputStreamReader(process.inputStream)).use { reader ->
                var line: String?
                while (reader.readLine().also { line = it } != null) {
                    val parts = line!!.trim().split("\\\\s+".toRegex())
                    if (parts.size >= 4 && isPrivateClientIp(parts[0])) {
                        val ip = parts[0]
                        val macIdx = parts.indexOf("lladdr")
                        val mac = if (macIdx != -1 && macIdx + 1 < parts.size) {
                            parts[macIdx + 1].uppercase()
                        } else {
                            "00:00:00:00:00:00"
                        }
                        val state = parts.last().uppercase()
                        if (state != "FAILED" && state != "INCOMPLETE" && mac != "00:00:00:00:00:00") {
                            map[ip] = mac to state
                        }
                    }
                }
            }
        } catch (_: Exception) {
            // Pada Android 10+ SELinux bisa memblokir 'ip neigh'
        }

        // 2. Fallback /proc/net/arp (Android lama / perangkat tertentu)
        if (map.isEmpty()) {
            try {
                val arpFile = File("/proc/net/arp")
                if (arpFile.exists() && arpFile.canRead()) {
                    arpFile.readLines().drop(1).forEach { line ->
                        val parts = line.trim().split("\\\\s+".toRegex())
                        if (parts.size >= 4 && isPrivateClientIp(parts[0])) {
                            val ip = parts[0]
                            val flags = parts[2]
                            val mac = parts[3].uppercase()
                            if (mac != "00:00:00:00:00:00" && flags != "0x0") {
                                map[ip] = mac to "REACHABLE"
                            }
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }

        return map
    }

    private fun isPrivateClientIp(ip: String): Boolean {
        return ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")
    }

    inner class HotspotBridge(private val context: Context) {

        @JavascriptInterface
        fun getHotspotInfoJson(): String {
            val (gatewayIp, ifaceName, hotspotDetected) = detectHotspotGateway()
            return JSONObject().apply {
                put("gatewayIp", gatewayIp)
                put("interfaceName", ifaceName)
                put("proxyPort", LocalProxyService.PROXY_PORT)
                put("proxyRunning", LocalProxyService.isServiceRunning.get())
                put("hotspotDetected", hotspotDetected)
                put("usageStatsGranted", hasUsageStatsPermission())
                put("androidSdk", Build.VERSION.SDK_INT)
            }.toString()
        }

        /**
         * Menggabungkan daftar klien aktif dari LocalProxyService (selalu jalan non-root)
         * dengan tabel ARP ('ip neigh' / '/proc/net/arp') jika tersedia.
         */
        @JavascriptInterface
        fun getConnectedDevicesJson(): String {
            val devicesArray = JSONArray()
            val arpMap = readArpEntries()
            val allIps = LinkedHashSet<String>()
            allIps.addAll(LocalProxyService.proxyActiveClients.keys)
            allIps.addAll(arpMap.keys)

            val now = System.currentTimeMillis()
            for (ip in allIps) {
                val arpEntry = arpMap[ip]
                val lastSeen = LocalProxyService.proxyActiveClients[ip]
                val isProxyMode = lastSeen != null
                val rxBytes = LocalProxyService.clientRxBytes[ip]?.get() ?: 0L
                val txBytes = LocalProxyService.clientTxBytes[ip]?.get() ?: 0L

                val status = when {
                    lastSeen != null && (now - lastSeen) < 45_000L -> "REACHABLE"
                    arpEntry != null -> arpEntry.second
                    else -> "STALE"
                }

                // Jika MAC disembunyikan SELinux, gunakan pseudo-MAC stabil berbasis IP
                val mac = arpEntry?.first ?: buildPseudoMac(ip)

                val obj = JSONObject().apply {
                    put("ip", ip)
                    put("mac", mac)
                    put("status", status)
                    put("rxBytes", rxBytes)
                    put("txBytes", txBytes)
                    put("isProxyMode", isProxyMode)
                }
                devicesArray.put(obj)
            }
            return devicesArray.toString()
        }

        private fun buildPseudoMac(ip: String): String {
            val octets = ip.split(".").map { it.toIntOrNull()?.and(0xFF) ?: 0 }
            val a = octets.getOrElse(0) { 192 }
            val b = octets.getOrElse(1) { 168 }
            val c = octets.getOrElse(2) { 43 }
            val d = octets.getOrElse(3) { 1 }
            return String.format("02:00:%02X:%02X:%02X:%02X", a, b, c, d)
        }

        @JavascriptInterface
        fun getTrafficStatsJson(): String {
            val result = JSONObject()
            val usageGranted = hasUsageStatsPermission()
            result.put("usageStatsGranted", usageGranted)

            try {
                val mRx = TrafficStats.getMobileRxBytes()
                val mTx = TrafficStats.getMobileTxBytes()
                if (mRx >= 0 && mTx >= 0) {
                    result.put("mobileRxBytes", mRx)
                    result.put("mobileTxBytes", mTx)
                }

                if (usageGranted) {
                    val nsm = context.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
                    val startTime = System.currentTimeMillis() - (24 * 60 * 60 * 1000L)
                    val endTime = System.currentTimeMillis()

                    @Suppress("DEPRECATION")
                    val bucket = nsm.querySummaryForDevice(
                        ConnectivityManager.TYPE_MOBILE,
                        null,
                        startTime,
                        endTime
                    )
                    result.put("totalRxBytes", bucket.rxBytes)
                    result.put("totalTxBytes", bucket.txBytes)
                }
            } catch (e: Exception) {
                result.put("error", e.message)
            }
            return result.toString()
        }

        @JavascriptInterface
        fun startProxy() {
            runOnUiThread { startLocalProxyService() }
        }

        @JavascriptInterface
        fun stopProxy() {
            runOnUiThread { stopLocalProxyService() }
        }

        @JavascriptInterface
        fun resetProxyCounters() {
            LocalProxyService.resetAllStats()
        }

        @JavascriptInterface
        fun openUsageAccessSettings() {
            runOnUiThread {
                startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
            }
        }
    }
}`;

export const APP_BUILD_GRADLE_KTS = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.hotspot.monitor.nonroot"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.hotspot.monitor.nonroot"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
    implementation("com.google.android.material:material:1.12.0")
}`;

export const ROOT_BUILD_GRADLE_KTS = `plugins {
    id("com.android.application") version "8.5.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}`;

export const SETTINGS_GRADLE_KTS = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "HotspotMonitorPro"
include(":app")`;

export const GRADLE_PROPERTIES = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true`;

export const STRINGS_XML = `<resources>
    <string name="app_name">Hotspot Monitor Pro</string>
</resources>`;

export const THEMES_XML = `<resources>
    <style name="Theme.HotspotMonitorPro" parent="Theme.Material3.Dark.NoActionBar">
        <item name="android:statusBarColor">#090d16</item>
        <item name="android:navigationBarColor">#090d16</item>
        <item name="android:windowBackground">#090d16</item>
    </style>
</resources>`;

export const PROGUARD_RULES_PRO = `# Pertahankan method JavascriptInterface untuk WebView
-keepattributes JavascriptInterface
-keepclassmembers class com.hotspot.monitor.nonroot.MainActivity$HotspotBridge {
    @android.webkit.JavascriptInterface <methods>;
}`;

export const README_BUILD_APK = `# Panduan Build APK Hotspot Monitor Pro (Non-Root Android)

Proyek Android Studio ini siap dikompilasi menjadi file \`.apk\`.

## Langkah Build di Android Studio (Lokal)

1. Build aplikasi web dengan path relatif agar dapat dimuat dari \`file:///android_asset/\`:
   \`\`\`bash
   npm install
   npx vite build --base=./
   \`\`\`
2. Salin seluruh isi folder \`dist/\` ke dalam:
   \`app/src/main/assets/\`
   (pastikan ada file \`app/src/main/assets/index.html\`).
3. Buka folder proyek Android ini di **Android Studio Hedgehog / Jellyfish / Ladybug** (JDK 17).
4. Tunggu proses **Gradle Sync** selesai.
5. Pilih menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
6. File APK hasil build tersedia di:
   \`app/build/outputs/apk/debug/app-debug.apk\`

## Langkah Build Otomatis via GitHub Actions

Jika repository ini di-push ke GitHub, workflow \`.github/workflows/build-apk.yml\` akan otomatis:
- Menjalankan \`npm ci && npx vite build --base=./\`
- Menyalin \`dist/\` ke \`android/app/src/main/assets/\`
- Menjalankan Gradle \`assembleDebug\`
- Mengunggah file **HotspotMonitorPro-debug-apk** di tab **Actions → Artifacts**.

## Catatan Penggunaan di Perangkat Android

- Izinkan **Notifikasi** (Android 13+) agar notifikasi *foreground service* proxy tetap berjalan.
- Ketuk **Aktifkan Izin Usage Access** di dalam aplikasi agar statistik total kuota seluler (\`NetworkStatsManager\`) dapat dibaca.
- Untuk pelacakan per-perangkat yang akurat tanpa root, atur **Wi-Fi Proxy Manual** di HP klien ke **Host / Gateway** dan **Port 8080** yang tampil otomatis di aplikasi.
- Keterbatasan Android Non-Root: trafik UDP (game online, VoIP, QUIC) tidak melewati HTTP/HTTPS proxy, dan Android 10+ dapat membatasi pembacaan MAC asli lewat \`ip neigh\`.
`;
