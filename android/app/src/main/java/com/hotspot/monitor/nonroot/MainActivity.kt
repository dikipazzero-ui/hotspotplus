package com.hotspot.monitor.nonroot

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
                    val parts = line!!.trim().split("\\s+".toRegex())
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
                        val parts = line.trim().split("\\s+".toRegex())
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
}
