export const COURSES = [
  { id: 'ds', name: '数据结构', day: 0, start: 3, span: 2, room: '理科楼 302', shortRoom: '理302', teacher: '陈老师', weeks: '1–16周', parity: 'all', color: 'red' },
  { id: 'math', name: '离散数学', day: 0, start: 7, span: 2, room: '理科楼 205', shortRoom: '理205', teacher: '李老师', weeks: '1–16周', parity: 'all', color: 'gold' },
  { id: 'eng', name: '大学英语', day: 1, start: 1, span: 2, room: '行知楼 106', shortRoom: '行106', teacher: '王老师', weeks: '1–16周', parity: 'all', color: 'mauve' },
  { id: 'pe', name: '体育', day: 1, start: 5, span: 2, room: '华凤校区体育馆', shortRoom: '体育馆', teacher: '赵老师', weeks: '1–16周', parity: 'all', color: 'gold' },
  { id: 'os', name: '操作系统', day: 2, start: 3, span: 2, room: '理科楼 406', shortRoom: '理406', teacher: '刘老师', weeks: '1–16周', parity: 'all', color: 'mauve' },
  { id: 'lab', name: '算法实验', day: 2, start: 7, span: 3, room: '实验楼 503', shortRoom: '实503', teacher: '陈老师', weeks: '3–15周 · 单周', parity: 'odd', color: 'red' },
  { id: 'edu', name: '教育心理学', day: 3, start: 1, span: 2, room: '行知楼 208', shortRoom: '行208', teacher: '周老师', weeks: '1–16周', parity: 'all', color: 'gold' },
  { id: 'ds2', name: '数据结构', day: 3, start: 5, span: 2, room: '理科楼 302', shortRoom: '理302', teacher: '陈老师', weeks: '1–16周', parity: 'all', color: 'red' },
  { id: 'net', name: '计算机网络', day: 4, start: 3, span: 2, room: '理科楼 307', shortRoom: '理307', teacher: '黄老师', weeks: '1–16周', parity: 'all', color: 'mauve' },
  { id: 'even', name: '网络实验', day: 4, start: 7, span: 2, room: '实验楼 402', shortRoom: '实402', teacher: '黄老师', weeks: '2–16周 · 双周', parity: 'even', color: 'gold' },
];
export const IMPORT_COURSE = { id: 'import', name: '教师口语', day: 3, start: 9, span: 2, room: '行知楼 310', shortRoom: '行310', teacher: '杨老师', weeks: '9–16周', parity: 'all', color: 'gold' };
export const TIMES = ['08:00','08:50','10:20','11:10','14:00','14:50','16:20','17:10','19:00','19:50'];
export const WEEKDAYS = ['一','二','三','四','五','六','日'];
export const TASKS = [
  { id: 'task1', title: '二叉树的遍历与应用', course: '数据结构', kind: '作业', date: '2026-11-02', deadline: '今天 23:59', group: '今天', detail: '完成习题 5.1–5.4，并提交二叉树三种遍历方式的代码与运行截图。', platform: '学习通' },
  { id: 'task2', title: '英语听力练习 Unit 5', course: '大学英语', kind: '作业', date: '2026-11-03', deadline: '明天 20:00', group: '明天', detail: '完成 Unit 5 听力练习，阅读材料后回答课后问题。', platform: '学习通' },
  { id: 'task3', title: '操作系统随堂测验', course: '操作系统', kind: '考试', date: '2026-11-04', deadline: '11月4日 10:20', group: '本周', detail: '范围：进程与线程、进程同步。请提前到达理科楼 406。', platform: '课堂测验' },
  { id: 'task4', title: '图的最短路径实验', course: '算法实验', kind: '作业', date: '2026-11-06', deadline: '11月6日 23:59', group: '本周', detail: '实现 Dijkstra 算法，记录不同图规模下的运行结果，提交实验报告。', platform: '学习通' },
];
export const EXAMS = [
  { id: 'exam1', title: '操作系统', day: '04', month: '11月', date: '2026-11-04', time: '10:20–11:50', room: '理科楼 406', type: '随堂测验', seat: '随堂安排' },
  { id: 'exam2', title: '离散数学', day: '12', month: '11月', date: '2026-11-12', time: '14:00–16:00', room: '理科楼 205', type: '期中考试', seat: '18' },
  { id: 'exam3', title: '大学英语', day: '18', month: '12月', date: '2026-12-18', time: '09:00–11:00', room: '行知楼 106', type: '期末考试', seat: '23' },
];
export const GRADES = {
  '2025–2026 春': [{ name: '高等数学Ⅱ', score: 91, credits: 4 },{ name: '面向对象程序设计', score: 94, credits: 4 },{ name: '线性代数', score: 88, credits: 3 },{ name: '大学英语Ⅱ', score: 86, credits: 3 },{ name: '中国近现代史纲要', score: 92, credits: 3 }],
  '2025–2026 秋': [{ name: '高等数学Ⅰ', score: 89, credits: 4 },{ name: '程序设计基础', score: 95, credits: 4 },{ name: '大学英语Ⅰ', score: 87, credits: 3 },{ name: '计算机导论', score: 93, credits: 2 }],
};
export const NOTICES = [
  { id: 'n1', title: '关于领取2026级新生学生证的通知', source: '教务处', date: '2026-10-26', original: 'https://jwc.cwnu.edu.cn/info/1137/74094.htm', text: '请前往教务处原文查阅新生学生证领取安排。当前演示日期为11月2日，10月29日已过。具体领取方式、时间及后续安排以原文为准。' },
  { id: 'n2', title: '2026–2027学年校历', source: '学校', date: '2026-06-30', original: 'https://jwc.cwnu.edu.cn/info/1159/73034.htm', text: '本条提供教务处校历入口。教学周、考试周及假期安排请以学校公布的正式校历为准。' },
  { id: 'n3', title: '关于2026年秋季学期选课的通知', source: '教务处', date: '2026-08-28', original: 'https://jwc.cwnu.edu.cn/info/1137/73314.htm', text: '这是一条历史选课通知，当前选课安排请查阅教务系统及教务处最新公告。' },
  { id: 'n4', title: '本周开放实验室预约', source: '计算机学院', date: '2026-11-02', sample: true, text: '示例内容：本周实验室开放预约，供演示公告阅读与收藏流程。此处未发布真实预约安排。' },
  { id: 'n5', title: '十一月阅读分享会', source: '图书馆', date: '2026-11-01', sample: true, text: '示例内容：阅读分享会拟于本月举行。这是交互演示数据，真实活动请前往图书馆官方渠道查询。' },
];
export const DEFAULT_STATE = { version: 1, hidden: [], imported: false, completed: [], reminders: ['task1'], saved: [], read: ['n3'], bindings: { '教务': true, '朝阳码': false, '学习通': false }, syncs: { '教务': '09:41', '朝阳码': '未同步', '学习通': '未同步' }, room: '华凤 5舍 306', lowBalance: true, threshold: 20, taskReminder: true, noticeReminder: true, subscriptions: ['教务处','计算机学院'], refresh: '09:41', portalLink: '' };

export function weekDate(week, day = 0) { const date = new Date(2026, 10, 2 + (week - 9) * 7 + day); return date; }
export function activeCourses(week, hidden = [], imported = false) {
  return [...COURSES, ...(imported ? [IMPORT_COURSE] : [])].filter(c => !hidden.includes(c.id) && week >= (c.id === 'import' ? 9 : c.id === 'lab' ? 3 : 1) && week <= (c.id === 'lab' ? 15 : 16) && (c.parity === 'all' || (c.parity === 'odd' ? week % 2 === 1 : week % 2 === 0)));
}
