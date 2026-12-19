package cn.cwnu.campus.loginverify

import android.os.Bundle
import android.content.Intent
import androidx.compose.foundation.layout.Box
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import org.json.JSONObject
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle

private data class NativePage(val kind: String, val title: String = "", val url: String? = null, val token: String? = null)

class MainActivity : ComponentActivity() {
    private var learningSyncSequence by mutableIntStateOf(0)
    private var lifeSequence by mutableIntStateOf(0)
    private var lifeLink by mutableStateOf<String?>(null)
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent); setIntent(intent)
        if (LearningPolicy.isSyncLink(intent.dataString)) learningSyncSequence++
        if (LifePolicy.parseLink(intent.dataString) != null) { lifeLink = intent.dataString; lifeSequence++ }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState); enableEdgeToEdge()
        val campus = ViewModelProvider(this)[CampusViewModel::class.java]
        val timetable = ViewModelProvider(this)[TimetableViewModel::class.java]
        val learning = ViewModelProvider(this)[LearningViewModel::class.java]
        val notices = NativeNoticeRepository(this)
        if (savedInstanceState == null && LearningPolicy.isSyncLink(intent?.dataString)) learningSyncSequence++
        if (savedInstanceState == null && LifePolicy.parseLink(intent?.dataString) != null) { lifeLink = intent.dataString; lifeSequence++ }
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary = Color(0xFF7C2938), onPrimary = Color.White,
                background = Color(0xFFF7F3EC), surface = Color(0xFFFFFCF7), onSurface = Color(0xFF30272A), onBackground = Color(0xFF30272A))) {
                val campusState by campus.state.collectAsStateWithLifecycle()
                val timetableState by timetable.state.collectAsStateWithLifecycle()
                val learningState by learning.state.collectAsStateWithLifecycle()
                var page by remember { mutableStateOf<NativePage?>(null) }
                fun snapshot() = NativeSnapshot.create(campus.state.value, timetable.state.value, learning.state.value)
                fun returnHome() {
                    when (page?.kind) {
                        "campus" -> if (campus.state.value.loginVisible) campus.closeLogin()
                        "timetable" -> if (timetable.state.value.importVisible || timetable.state.value.preview != null) timetable.cancelImport()
                        "learning" -> if (learning.state.value.importVisible) learning.cancelImport()
                    }
                    page = null
                }
                val shell = remember {
                    CampusWebShell(this@MainActivity) { request, reply ->
                        lifecycleScope.launch {
                            try {
                                val p = request.params
                                var result: Any = JSONObject().put("accepted", true)
                                when (request.method) {
                                    "getState" -> result = snapshot()
                                    "openCampusLogin" -> { campus.openLogin(); page = NativePage("campus") }
                                    "refreshCampus" -> campus.refresh()
                                    "disconnectCampus" -> campus.logout()
                                    "openTimetableImport" -> { check(!timetable.state.value.loading) { "课表正在读取，请稍后重试。" }; timetable.openImport(); page = NativePage("timetable") }
                                    "clearTimetable" -> { check(timetable.clear(reportToScreen = false)?.await() == true) { "本机课表未清除，请稍后重试。" }; result = JSONObject().put("cleared", true) }
                                    "openLearningSync" -> { learning.requestSync(); page = NativePage("learning") }
                                    "clearLearning" -> { check(learning.clear(reportToScreen = false)?.await() == true) { "本机作业未清除，请稍后重试。" }; result = JSONObject().put("cleared", true) }
                                    "openLife" -> page = NativePage("life")
                                    "openHaile" -> startActivity(Intent(this@MainActivity, HaileActivity::class.java))
                                    "openCampusCode", "openCampusTransactions", "openCampusElectricity", "openCampusService" -> {
                                        val id = p.optString("id")
                                        val token = campus.officialToken()
                                        if (request.method == "openCampusService" && id == "scan") page = NativePage("life")
                                        else if (token == null) { campus.openLogin(); page = NativePage("campus") }
                                        else {
                                            val url = when (request.method) {
                                                "openCampusCode" -> "${LoginPolicy.SCHOOL_ORIGIN}/plat/pay"
                                                "openCampusTransactions" -> "${LoginPolicy.SCHOOL_ORIGIN}/campus-card/billing/list"
                                                "openCampusElectricity" -> CampusOfficialTarget.resolve(token, "electricity")
                                                else -> if (id == "bill") "${LoginPolicy.SCHOOL_ORIGIN}/campus-card/billing/list" else CampusOfficialTarget.resolve(token, id)
                                            }
                                            val title = when (request.method) { "openCampusCode" -> "朝阳码"; "openCampusTransactions" -> "消费记录"; "openCampusElectricity" -> "电费"; else -> "校园服务" }
                                            page = NativePage("official", title, url, token)
                                        }
                                    }
                                    "openLearningTask" -> {
                                        val task = learning.state.value.snapshots.firstOrNull { it.accountId == p.getString("accountId") }?.courses
                                            ?.firstOrNull { it.id == p.getString("courseId") && it.classId == p.getString("classId") }?.tasks
                                            ?.firstOrNull { it.id == p.getString("taskId") } ?: error("本机作业记录已变更，请同步后重试。")
                                        check(LearningPolicy.isTask(task.url)); page = NativePage("official", "学习通作业", task.url)
                                    }
                                    "openExternal" -> {
                                        val url = p.getString("url")
                                        require(url.length <= 3000 && OfficialFeaturePolicy.allowsPublic(url)) { "此资料链接尚未接入。" }
                                        page = NativePage("public", "", url)
                                    }
                                    "getNoticeSources" -> result = notices.catalogue()
                                    "getNotices" -> {
                                        val college = p.optString("collegeId", ""); require(college.length <= 100)
                                        if (p.has("refresh")) require(p.get("refresh") is Boolean)
                                        result = notices.list(college)
                                    }
                                }
                                reply(result, null)
                            } catch (cancelled: CancellationException) { throw cancelled }
                            catch (failure: Exception) { reply(null, if (failure is IllegalArgumentException || failure is IllegalStateException) failure.message?.take(240) ?: "操作未完成，请重试。" else "操作未完成，请检查网络后重试。") }
                        }
                    }
                }
                DisposableEffect(shell) { onDispose { shell.destroy() } }
                LaunchedEffect(campusState, timetableState, learningState) { shell.update(snapshot()) }
                LaunchedEffect(page) { if (page == null) shell.update(snapshot()) }
                LaunchedEffect(campusState.loginVisible) { if (campusState.loginVisible) page = NativePage("campus") }
                LaunchedEffect(campusState.busy, campusState.loginVisible) { if (page?.kind == "campus" && !campus.state.value.busy && !campus.state.value.loginVisible) page = null }
                LaunchedEffect(timetableState.loading, timetableState.importVisible, timetableState.preview) {
                    val value = timetable.state.value
                    if (page?.kind == "timetable" && !value.loading && !value.importVisible && value.preview == null) page = null
                }
                LaunchedEffect(learningState.loading, learningState.importVisible) { if (page?.kind == "learning" && !learning.state.value.loading && !learning.state.value.importVisible) page = null }
                LaunchedEffect(learningSyncSequence) { if (learningSyncSequence > 0) { learning.requestSync(); page = NativePage("learning") } }
                LaunchedEffect(lifeSequence) { if (lifeSequence > 0) page = NativePage("life") }
                BackHandler { if (page != null) returnHome() else shell.back { moveTaskToBack(true) } }
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).windowInsetsPadding(WindowInsets.safeDrawing)) {
                    AndroidView(factory = { shell.webView }, modifier = Modifier.fillMaxSize())
                    page?.let { selected ->
                        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                TextButton(onClick = ::returnHome) { Text("‹ 返回朝阳") }
                                if (selected.title.isNotBlank()) Text(selected.title, Modifier.padding(12.dp), style = MaterialTheme.typography.titleSmall)
                            }
                            Box(Modifier.weight(1f)) {
                                when (selected.kind) {
                                    "campus" -> if (campusState.loginVisible) LoginScreen(campus::acceptLoginToken, ::returnHome)
                                        else Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) { if (campusState.busy) CircularProgressIndicator(); Text(campusState.message) }
                                    "timetable" -> TimetableScreen(timetableState, timetable)
                                    "learning" -> LearningScreen(learningState, learning)
                                    "life" -> LifeScreen(lifeLink, lifeSequence) { lifeLink = null }
                                    "official", "public" -> OfficialFeatureScreen(selected.url!!, selected.token, selected.kind == "public")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OfficialFeatureScreen(url: String, token: String?, public: Boolean) {
    val context = LocalContext.current
    var status by remember(url) { mutableStateOf("正在打开官方页面…") }
    val session = remember(url) { OfficialFeatureSession(context, url, token, public) { status = it } }
    DisposableEffect(session) { onDispose { session.destroy() } }
    BackHandler(enabled = session.webView.canGoBack()) { session.webView.goBack() }
    Column(Modifier.fillMaxSize()) {
        if (status.isNotBlank()) Text(status, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), style = MaterialTheme.typography.bodySmall)
        AndroidView(factory = { session.webView }, modifier = Modifier.fillMaxWidth().weight(1f))
    }
}

@Composable
private fun LoginScreen(onToken: (String) -> Unit, onCancel: () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var status by remember { mutableStateOf("请在学校官方页面完成统一认证。") }
    val session = remember(context) { OfficialLoginSession(context, onToken) { status = it } }
    DisposableEffect(session, lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> session.resume()
                Lifecycle.Event.ON_PAUSE -> session.pause()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) session.resume()
        onDispose { lifecycle.removeObserver(observer); session.destroy() }
    }
    BackHandler { if (session.webView.canGoBack()) session.webView.goBack() else onCancel() }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = onCancel) { Text("取消登录") }
            TextButton(onClick = session::checkAgain) { Text("检查登录结果") }
        }
        Text("学校统一认证", modifier = Modifier.padding(horizontal = 20.dp), fontWeight = FontWeight.SemiBold)
        Text(status, modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp), style = MaterialTheme.typography.bodySmall)
        AndroidView(factory = { session.webView }, modifier = Modifier.fillMaxWidth().weight(1f))
    }
}
