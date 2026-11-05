package cn.cwnu.campus.loginverify;

import androidx.annotation.NonNull;
import androidx.room.Dao;
import androidx.room.Database;
import androidx.room.Entity;
import androidx.room.ForeignKey;
import androidx.room.Insert;
import androidx.room.Query;
import androidx.room.RoomDatabase;
import androidx.room.Transaction;
import java.util.List;

@Database(entities = {LearningDatabase.CourseRow.class, LearningDatabase.TaskRow.class}, version = 2, exportSchema = false)
public abstract class LearningDatabase extends RoomDatabase {
    public abstract LearningDao learning();

    @Entity(tableName = "learning_courses", primaryKeys = {"accountId", "courseId", "classId"})
    public static class CourseRow {
        @NonNull public String accountId = "";
        @NonNull public String courseId = "";
        @NonNull public String classId = "";
        @NonNull public String name = "";
        public long collectedAt;
    }
    @Entity(tableName = "learning_tasks", primaryKeys = {"accountId", "courseId", "classId", "id"},
            foreignKeys = @ForeignKey(entity = CourseRow.class, parentColumns = {"accountId", "courseId", "classId"},
                    childColumns = {"accountId", "courseId", "classId"}, onDelete = ForeignKey.CASCADE))
    public static class TaskRow {
        @NonNull public String accountId = "";
        @NonNull public String courseId = "";
        @NonNull public String classId = "";
        @NonNull public String id = "";
        @NonNull public String title = "";
        @NonNull public String statusText = "";
        @NonNull public String url = "";
        public String deadlineText;
        public String timeText;
    }
    @Dao public abstract static class LearningDao {
        @Query("SELECT * FROM learning_courses ORDER BY collectedAt DESC, courseId, classId") public abstract List<CourseRow> courses();
        @Query("SELECT * FROM learning_courses WHERE accountId=:accountId AND courseId=:courseId AND classId=:classId")
        public abstract CourseRow course(String accountId, String courseId, String classId);
        @Query("SELECT * FROM learning_tasks WHERE accountId=:accountId AND courseId=:courseId AND classId=:classId ORDER BY id")
        public abstract List<TaskRow> tasks(String accountId, String courseId, String classId);
        @Insert public abstract void insertCourses(List<CourseRow> rows);
        @Insert public abstract void insertTasks(List<TaskRow> rows);
        @Query("DELETE FROM learning_courses WHERE accountId=:accountId AND courseId=:courseId AND classId=:classId")
        public abstract void deleteCourse(String accountId, String courseId, String classId);
        @Query("DELETE FROM learning_courses") public abstract void clear();
        @Transaction public void merge(List<CourseRow> courses, List<TaskRow> tasks) {
            for (CourseRow incoming : courses) {
                CourseRow old = course(incoming.accountId, incoming.courseId, incoming.classId);
                if (old != null && old.collectedAt >= incoming.collectedAt) throw new IllegalStateException("STALE_IMPORT");
            }
            for (CourseRow incoming : courses) deleteCourse(incoming.accountId, incoming.courseId, incoming.classId);
            insertCourses(courses);
            insertTasks(tasks);
        }
    }
}
