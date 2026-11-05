package cn.cwnu.campus.loginverify

import android.content.Context
import androidx.room.Room
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

internal class LearningRepository(context: Context, suppliedDatabase: LearningDatabase? = null) {
    private val database = suppliedDatabase ?: Room.databaseBuilder(context.applicationContext, LearningDatabase::class.java, "chaoxing-learning.db")
        .addMigrations(MIGRATION_1_2).build()
    private val dao = database.learning()
    fun read(): List<LearningSnapshot> = database.runInTransaction<List<LearningSnapshot>> {
        dao.courses().groupBy { it.accountId }.map { (accountId, courses) ->
            LearningSnapshot(accountId, courses.map { c -> LearningCourse(c.courseId, c.classId, c.name,
                dao.tasks(accountId, c.courseId, c.classId).map { LearningTask(it.id, it.title, it.statusText, it.url, it.deadlineText, it.timeText) }, c.collectedAt) })
        }
    }
    fun merge(data: LearningSnapshot) {
        val courses = data.courses.map { c -> LearningDatabase.CourseRow().apply {
            accountId = data.accountId; courseId = c.id; classId = c.classId; name = c.name; collectedAt = c.collectedAt
        } }
        val tasks = data.courses.flatMap { c -> c.tasks.map { t -> LearningDatabase.TaskRow().apply {
            accountId = data.accountId; courseId = c.id; classId = c.classId; id = t.id; title = t.title; statusText = t.statusText; url = t.url
            deadlineText = t.deadlineText; timeText = t.timeText
        } } }
        dao.merge(courses, tasks)
    }
    fun clear() = dao.clear()
    fun close() = database.close()
    companion object {
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE learning_tasks ADD COLUMN deadlineText TEXT")
                db.execSQL("ALTER TABLE learning_tasks ADD COLUMN timeText TEXT")
            }
        }
    }
}
