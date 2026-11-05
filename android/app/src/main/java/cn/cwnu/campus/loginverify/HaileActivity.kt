package cn.cwnu.campus.loginverify

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.ByteArrayInputStream

/** A private process/profile keeps official Haile login storage separate from school WebViews. */
class HaileActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        if (Build.VERSION.SDK_INT >= 28 && !profileReady) {
            WebView.setDataDirectorySuffix("haile")
            profileReady = true
        }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                if (Build.VERSION.SDK_INT < 28) {
                    Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text("海乐生活", style = MaterialTheme.typography.headlineMedium)
                        Text("独立网页登录需要 Android 9 或更高版本。当前系统无法创建隔离的海乐网页登录会话。")
                        TextButton(onClick = ::finish) { Text("返回生活服务") }
                    }
                } else {
                    var status by remember { mutableStateOf("正在打开海乐官方网页…") }
                    val session = remember { HaileWebSession(this) { status = it } }
                    val lifecycle = LocalLifecycleOwner.current.lifecycle
                    DisposableEffect(session, lifecycle) {
                        val observer = LifecycleEventObserver { _, event -> when (event) {
                            Lifecycle.Event.ON_RESUME -> session.resume()
                            Lifecycle.Event.ON_PAUSE -> session.pause()
                            else -> Unit
                        } }
                        lifecycle.addObserver(observer)
                        if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) session.resume()
                        onDispose { lifecycle.removeObserver(observer); session.destroy() }
                    }
                    BackHandler { if (session.webView.canGoBack()) session.webView.goBack() else finish() }
                    Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            TextButton(onClick = ::finish) { Text("返回生活服务") }
                            TextButton(onClick = session::checkPage) { Text("检查页面") }
                        }
                        Text("海乐官方网页 · h5.haier-ioc.com", Modifier.padding(horizontal = 16.dp), style = MaterialTheme.typography.titleMedium)
                        Text(status, Modifier.padding(16.dp), style = MaterialTheme.typography.bodySmall)
                        AndroidView(factory = { session.webView }, modifier = Modifier.fillMaxWidth().weight(1f))
                    }
                }
            }
        }
    }
    companion object { private var profileReady = false }
}

@SuppressLint("SetJavaScriptEnabled")
internal class HaileWebSession(context: android.content.Context, private val status: (String) -> Unit) {
    private var destroyed = false
    private var foreground = false
    private var generation = 0
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private var check: Runnable? = null
    val webView = WebView(context).apply {
        WebView.setWebContentsDebuggingEnabled(false)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
        }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (LifePolicy.allowsHaileNavigation(request.url.toString())) return false
                if (request.isForMainFrame) status("已停止外部跳转。此入口仅打开海乐官方网页；微信、支付宝与支付唤起暂不支持。")
                return true
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (LifePolicy.allowsHaileResource(request.url.toString())) return null
                return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                invalidate()
                if (!LifePolicy.allowsHaileNavigation(url)) { view.stopLoading(); status("页面地址不在海乐官方允许范围内。") }
                else status("正在加载海乐官方页面；登录状态由官方网页显示。")
            }
            override fun onPageFinished(view: WebView, url: String?) {
                if (LifePolicy.allowsHaileNavigation(url) && this@HaileWebSession.foreground) scheduleCheck()
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                handler.cancel(); invalidate(); status("海乐网页证书校验失败，已取消连接。")
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) { invalidate(); status("海乐官方网页未能加载，请检查网络后重新打开。") }
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) { invalidate(); status("海乐官方网页暂时不可用（${response.statusCode}）。") }
            }
        }
        loadUrl(LifePolicy.HAILE_LOGIN)
    }
    fun checkPage() {
        if (destroyed || !foreground || !LifePolicy.allowsHaileNavigation(webView.url)) return
        val current = generation
        // Inspect visible form structure only. Never read values, cookies, storage, Vue state or tokens.
        webView.evaluateJavascript("""
            (() => { if (window !== window.top || location.origin !== 'https://h5.haier-ioc.com') return false;
              return Array.from(document.querySelectorAll('input')).some(e =>
                e.getClientRects().length && e.type !== 'checkbox' && e.type !== 'hidden'); })()
        """.trimIndent()) { result ->
            if (current != generation || destroyed || !foreground || !LifePolicy.allowsHaileNavigation(webView.url)) return@evaluateJavascript
            status(if (result == "true") "官方页面已显示输入表单，请在网页内操作。账户状态尚未由本应用验证；网页会话仅保存在本机。"
                else "当前官方 H5 未显示登录表单，可能需要微信或支付宝环境。尚未确认登录；可查看网页提示或返回。")
        }
    }
    private fun scheduleCheck() {
        check?.let(handler::removeCallbacks)
        check = Runnable { checkPage() }.also { handler.postDelayed(it, 8_000) }
    }
    private fun invalidate() { generation++; check?.let(handler::removeCallbacks); check = null }
    fun resume() { if (destroyed) return; foreground = true; webView.onResume(); scheduleCheck() }
    fun pause() { foreground = false; invalidate(); if (!destroyed) { CookieManager.getInstance().flush(); webView.onPause() } }
    fun destroy() {
        if (destroyed) return
        destroyed = true; foreground = false; invalidate()
        CookieManager.getInstance().flush()
        webView.stopLoading()
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.webChromeClient = null; webView.webViewClient = WebViewClient(); webView.destroy()
    }
}
