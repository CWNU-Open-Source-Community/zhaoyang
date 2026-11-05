package cn.cwnu.campus.loginverify

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

@Composable
internal fun LearningScreen(state: LearningUiState, model: LearningViewModel) {
    if (state.importVisible) { LearningImportScreen(model::receive, model::cancelImport); return }
    var filter by remember { mutableIntStateOf(0) }
    var accounts by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    val snapshot = state.snapshots.find { it.accountId == state.accountId }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("学习通作业", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold)
        Text(state.message)
        if (state.loading) CircularProgressIndicator()
        Button(onClick = model::requestSync, enabled = !state.loading, modifier = Modifier.fillMaxWidth()) { Text(if (snapshot == null) "登录学习通并同步" else "同步学习通") }
        Text("登录后自动同步目录可见课程，完成后自动保存并返回。再次同步会使用已有登录状态。", style = MaterialTheme.typography.bodySmall)
        if (snapshot != null) {
            Column {
                OutlinedButton(onClick = { accounts = true }) { Text("本机账户 ${snapshot.accountId.take(6)} · 切换") }
                DropdownMenu(expanded = accounts, onDismissRequest = { accounts = false }) {
                    state.snapshots.forEach { s -> DropdownMenuItem(text = { Text("账户 ${s.accountId.take(6)}") }, onClick = { accounts = false; model.account(s.accountId) }) }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                listOf("全部", "未交", "已交待批").forEachIndexed { index, title ->
                    TextButton(onClick = { filter = index }) { Text(if (filter == index) "● $title" else title) }
                }
            }
            snapshot.courses.forEach { course ->
                val tasks = course.tasks.filter { filter == 0 || filter == 1 && it.statusText == "未交" || filter == 2 && it.statusText == "待批阅" }
                Text(course.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("${course.tasks.size} 项作业 · 本课程列表已读全", style = MaterialTheme.typography.bodySmall)
                Text("更新于 ${SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA).apply { timeZone = TimeZone.getTimeZone("Asia/Shanghai") }.format(Date(course.collectedAt))}", style = MaterialTheme.typography.bodySmall)
                if (tasks.isEmpty()) Text(if (course.tasks.isEmpty()) "该课程暂无作业。" else "此筛选下没有作业。", style = MaterialTheme.typography.bodySmall)
                tasks.forEach { task ->
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(task.title, fontWeight = FontWeight.SemiBold)
                            Text(task.statusText, color = MaterialTheme.colorScheme.primary)
                            if (task.deadlineText != null) Text("截止：${task.deadlineText}", style = MaterialTheme.typography.bodySmall)
                            else if (task.statusText == "未交") Text("截止时间未读取", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            TextButton(onClick = { confirmClear = true }, enabled = !state.loading) { Text("清除本机学习通列表") }
        }
    }
    if (confirmClear) AlertDialog(onDismissRequest = { confirmClear = false }, title = { Text("清除本机学习通列表？") },
        text = { Text("删除本应用保存的全部学习通课程和作业列表。") },
        confirmButton = { TextButton(onClick = { confirmClear = false; model.clear() }) { Text("清除") } },
        dismissButton = { TextButton(onClick = { confirmClear = false }) { Text("取消") } })
}

@Composable
private fun LearningImportScreen(onData: (LearningBatch) -> Unit, onCancel: () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var status by remember { mutableStateOf("请完成学习通登录，随后自动同步目录可见课程。") }
    val session = remember(context) { LearningWebSession(context, onData) { status = it } }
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
    BackHandler { onCancel() }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = onCancel) { Text("取消同步") }
            TextButton(onClick = session::retry) { Text("重试当前页") }
        }
        Text("登录 → 自动同步 → 保存并返回", modifier = Modifier.padding(horizontal = 16.dp), fontWeight = FontWeight.SemiBold)
        Text(status, modifier = Modifier.padding(16.dp), style = MaterialTheme.typography.bodySmall)
        AndroidView(factory = { session.container }, modifier = Modifier.fillMaxWidth().weight(1f))
    }
}
