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

@Composable
internal fun TimetableScreen(state: TimetableUiState, model: TimetableViewModel) {
    if (state.importVisible) { AcademicImportScreen(model::receive, model::cancelImport); return }
    var showCourses by remember { mutableStateOf(false) }
    var showTerms by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    val data = state.data
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("我的课表", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold)
        Text(state.message, style = MaterialTheme.typography.bodyMedium)
        if (state.loading) CircularProgressIndicator()
        Button(onClick = model::openImport, enabled = !state.loading, modifier = Modifier.fillMaxWidth()) {
            Text(if (data == null) "登录学校并导入课表" else "从学校更新课表")
        }
        if (data != null) {
            Column {
                OutlinedButton(onClick = { showTerms = true }, enabled = !state.loading) { Text("${data.semester.name} · 账户 ${data.accountId.take(6)}") }
                DropdownMenu(expanded = showTerms, onDismissRequest = { showTerms = false }) {
                    state.terms.forEach { term ->
                        DropdownMenuItem(text = { Text("${term.name} · 账户 ${term.accountId.take(6)}") },
                            onClick = { showTerms = false; model.selectTerm(term) })
                    }
                }
            }
            Text("${data.semester.startDate} — ${data.semester.endDate} · ${data.semester.weekCount} 周", style = MaterialTheme.typography.bodySmall)
            Text("${data.courses.size} 门课程 · ${data.sessions.size} 条排课 · ${data.unscheduledCourses.size} 门未排课", style = MaterialTheme.typography.bodySmall)
            Text("导入于 ${SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.CHINA).format(Date(data.importedAt))}", style = MaterialTheme.typography.bodySmall)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TextButton(onClick = { showCourses = false }) { Text(if (!showCourses) "● 周课表" else "周课表") }
                TextButton(onClick = { showCourses = true }) { Text(if (showCourses) "● 全部课程" else "全部课程") }
            }
            if (showCourses) {
                if (data.courses.isEmpty()) Text("此学期没有课程。")
                data.courses.forEach { course ->
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(course.name, fontWeight = FontWeight.SemiBold)
                            Text(listOf(course.code, course.credits?.let { "$it 学分" }.orEmpty(), course.teachers.joinToString("、"))
                                .filter { it.isNotBlank() }.joinToString(" · "))
                            val scheduled = data.sessions.any { it.courseId == course.id }
                            Text(if (!scheduled) "未排课" else "${data.sessions.count { it.courseId == course.id }} 次上课")
                            if (!course.published) Text("学校尚未发布 · 不显示在周课表中", color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = { model.week(state.week - 1) }, enabled = state.week > 1) { Text("上一周") }
                    TextButton(onClick = { model.week(AcademicDates.currentWeek(data.semester)) }) { Text("第 ${state.week} 周 · 本周") }
                    TextButton(onClick = { model.week(state.week + 1) }, enabled = state.week < data.semester.weekCount) { Text("下一周") }
                }
                val firstDay = AcademicDates.day(data.semester.startDate) + (state.week - 1) * 7
                val published = data.publishedSessions
                repeat(7) { offset ->
                    val day = firstDay + offset
                    val date = AcademicDates.text(day)
                    val daySessions = published.filter { it.date == date }.sortedBy { it.startUnit }
                    val dayName = SimpleDateFormat("MM月dd日 EEEE", Locale.CHINA).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.format(Date(day * 86_400_000))
                    Text(dayName + if (day == AcademicDates.today()) " · 今天" else "", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
                    if (daySessions.isEmpty()) Text("当天无已发布课程", style = MaterialTheme.typography.bodySmall)
                    daySessions.forEach { session ->
                        val course = data.courses.first { it.id == session.courseId }
                        Card(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(course.name, fontWeight = FontWeight.SemiBold)
                                Text("第 ${session.startUnit}–${session.endUnit} 节 · ${session.startTime}–${session.endTime}")
                                Text(session.room ?: "地点待确认")
                                if (session.teachers.isNotEmpty()) Text(session.teachers.joinToString("、"), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
                Text("按实际上课日期显示；节次和时间采用学校作息表。", style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = { confirmClear = true }, enabled = !state.loading) { Text("清除本机课表") }
        }
    }
    state.preview?.let { preview ->
        AlertDialog(onDismissRequest = { if (!state.loading) model.cancelImport() }, title = { Text("确认导入课表") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(preview.semester.name)
                    Text("本机账户 ${preview.accountId.take(6)}", style = MaterialTheme.typography.bodySmall)
                    Text("${preview.courses.size} 门课程，${preview.sessions.size} 条日期排课；${preview.unscheduledCourses.size} 门未排课课程将保留。")
                    Text(state.changes)
                    Text("确认后替换此账户、此学期的学校数据。")
                    if (state.loading) CircularProgressIndicator()
                }
            }, confirmButton = { TextButton(onClick = model::confirm, enabled = !state.loading) { Text("确认保存") } },
            dismissButton = { TextButton(onClick = model::cancelImport, enabled = !state.loading) { Text("取消") } })
    }
    if (confirmClear) AlertDialog(onDismissRequest = { confirmClear = false }, title = { Text("清除本机课表？") },
        text = { Text("删除本应用离线保存的全部账户和学期课表。之后可重新从学校导入。") },
        confirmButton = { TextButton(onClick = { confirmClear = false; model.clear() }) { Text("清除") } },
        dismissButton = { TextButton(onClick = { confirmClear = false }) { Text("取消") } })
}

@Composable
private fun AcademicImportScreen(onData: (String) -> Unit, onCancel: () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var status by remember { mutableStateOf("请完成学校认证，进入教务系统的“学生课表”。") }
    val session = remember(context) { AcademicWebSession(context, onData) { status = it } }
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
    BackHandler { if (!session.goBack()) onCancel() }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = onCancel) { Text("取消导入") }
            TextButton(onClick = session::portal) { Text("学校门户") }
            TextButton(onClick = session::retry) { Text("检查导入") }
        }
        Text("读取页面当前选中的学期后，自动返回导入预览。", modifier = Modifier.padding(horizontal = 16.dp), fontWeight = FontWeight.SemiBold)
        Text(status, modifier = Modifier.padding(16.dp), style = MaterialTheme.typography.bodySmall)
        AndroidView(factory = { session.container }, modifier = Modifier.fillMaxWidth().weight(1f))
    }
}
