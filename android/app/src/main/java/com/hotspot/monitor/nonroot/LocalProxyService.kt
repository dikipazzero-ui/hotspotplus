package com.hotspot.monitor.nonroot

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
                data[i] == '\r'.code.toByte() &&
                data[i + 1] == '\n'.code.toByte() &&
                data[i + 2] == '\r'.code.toByte() &&
                data[i + 3] == '\n'.code.toByte()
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
            val lines = headerText.split("\r\n")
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

                val okResponse = "HTTP/1.1 200 Connection Established\r\n\r\n"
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
                    if (!uri.rawQuery.isNullOrEmpty()) "$rawPath?${uri.rawQuery}" else rawPath
                } else {
                    rawTarget
                }

                val rebuiltHeaders = buildString {
                    append("$method $pathAndQuery $httpVersion\r\n")
                    for (line in lines.drop(1)) {
                        if (line.isEmpty()) continue
                        if (line.startsWith("Proxy-Connection:", ignoreCase = true)) continue
                        if (line.startsWith("Proxy-Authorization:", ignoreCase = true)) continue
                        append(line).append("\r\n")
                    }
                    append("\r\n")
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
}
