var CwnuAcademicImport = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // academic/collector.js
  var collector_exports = {};
  __export(collector_exports, {
    WEBVPN_ACADEMIC: () => WEBVPN_ACADEMIC,
    allowsPage: () => allowsPage,
    cancel: () => cancel,
    download: () => download,
    poll: () => poll,
    start: () => start
  });

  // shared/control-characters.mjs
  function hasC0(value) {
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) < 32) return true;
    }
    return false;
  }
  function replaceC0(value, replacement) {
    let result2 = "", start2 = 0;
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) >= 32) continue;
      result2 += value.slice(start2, i) + replacement;
      start2 = i + 1;
    }
    return result2 + value.slice(start2);
  }
  function isNonEmptyText(value, max = 300) {
    return typeof value === "string" && value.trim().length > 0 && value.length <= max && !hasC0(value);
  }

  // shared/timetable.mjs
  var MAX_SESSIONS = 12e3;
  var fail = (message) => {
    throw new Error(message);
  };
  var object = (v) => v && typeof v === "object" && !Array.isArray(v);
  var ident = (v) => isNonEmptyText(v, 160);
  var integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  var dayValue = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v + "T00:00:00Z")) && (/* @__PURE__ */ new Date(v + "T00:00:00Z")).toISOString().slice(0, 10) === v;
  var clock = (v) => typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
  var names = (v) => Array.isArray(v) && v.length <= 40 && v.every((n) => isNonEmptyText(n, 160));
  function validateTimetable(input) {
    var _a, _b;
    if (!object(input) || input.schemaVersion !== 1 || input.source !== "cwnu-jwxt") fail("\u8BF7\u9009\u62E9\u672C\u5E94\u7528\u5BFC\u51FA\u7684\u897F\u534E\u5E08\u5927\u8BFE\u8868\u6587\u4EF6\u3002");
    const { semester, courses, sessions, units } = input;
    if (!ident(input.accountKey) || !Number.isSafeInteger(input.importedAt) || input.importedAt <= 0) fail("\u8BFE\u8868\u7F3A\u5C11\u8D26\u6237\u6216\u540C\u6B65\u65F6\u95F4\u3002");
    if (!object(semester) || !ident(semester.id) || !isNonEmptyText(semester.name, 100) || !dayValue(semester.startDate) || !dayValue(semester.endDate) || semester.endDate < semester.startDate || !integer(semester.weekCount, 1, 60)) fail("\u8BFE\u8868\u5B66\u671F\u4FE1\u606F\u4E0D\u5B8C\u6574\u3002");
    if (!integer(input.currentWeek, 1, semester.weekCount)) fail("\u8BFE\u8868\u5468\u6B21\u65E0\u6548\u3002");
    if (!Array.isArray(courses) || courses.length > 500 || !Array.isArray(sessions) || sessions.length > MAX_SESSIONS || !Array.isArray(units) || !units.length || units.length > 30) fail("\u8BFE\u8868\u5185\u5BB9\u4E0D\u5B8C\u6574\u6216\u8D85\u51FA\u652F\u6301\u8303\u56F4\u3002");
    const unitMap = /* @__PURE__ */ new Map();
    for (const [i, u] of units.entries()) {
      if (!object(u) || u.index !== i + 1 || !clock(u.startTime) || !clock(u.endTime) || u.endTime <= u.startTime || i && u.startTime < units[i - 1].endTime) fail("\u8BFE\u8868\u4F5C\u606F\u65F6\u95F4\u65E0\u6548\u3002");
      unitMap.set(u.index, u);
    }
    const courseIds = /* @__PURE__ */ new Set();
    for (const c of courses) {
      if (!object(c) || !ident(c.id) || courseIds.has(c.id) || !isNonEmptyText(c.name) || typeof c.code !== "string" || c.code.length > 100 || !names(c.teachers) || !isNonEmptyText(c.state, 60) || typeof c.published !== "boolean" || !(c.credits === null || Number.isFinite(c.credits) && c.credits >= 0 && c.credits <= 100)) fail("\u8BFE\u7A0B\u4FE1\u606F\u65E0\u6548\u6216\u91CD\u590D\u3002");
      courseIds.add(c.id);
    }
    const sessionIds = /* @__PURE__ */ new Set();
    for (const s of sessions) {
      if (!object(s) || !ident(s.id) || sessionIds.has(s.id) || !courseIds.has(s.courseId) || typeof s.groupId !== "string" || s.groupId.length > 100 || !dayValue(s.date) || s.date < semester.startDate || s.date > semester.endDate || !integer(s.week, 1, semester.weekCount) || !integer(s.weekday, 1, 7) || !integer(s.startUnit, 1, units.length) || !integer(s.endUnit, s.startUnit, units.length) || !clock(s.startTime) || !clock(s.endTime) || s.startTime !== ((_a = unitMap.get(s.startUnit)) == null ? void 0 : _a.startTime) || s.endTime !== ((_b = unitMap.get(s.endUnit)) == null ? void 0 : _b.endTime) || !(s.room === null || isNonEmptyText(s.room, 500)) || !names(s.teachers) || !isNonEmptyText(s.kind, 100)) fail("\u6392\u8BFE\u65E5\u671F\u3001\u8282\u6B21\u6216\u8BFE\u7A0B\u5173\u8054\u65E0\u6548\uFF0C\u539F\u8BFE\u8868\u672A\u88AB\u8986\u76D6\u3002");
      sessionIds.add(s.id);
    }
    return {
      schemaVersion: 1,
      source: "cwnu-jwxt",
      importedAt: input.importedAt,
      accountKey: input.accountKey,
      semester: { id: semester.id, name: semester.name, startDate: semester.startDate, endDate: semester.endDate, weekCount: semester.weekCount },
      currentWeek: input.currentWeek,
      courses: courses.map((c) => ({ id: c.id, code: c.code, name: c.name, credits: c.credits, teachers: [...c.teachers], state: c.state, published: c.published })),
      sessions: sessions.map((s) => ({ id: s.id, courseId: s.courseId, groupId: s.groupId, date: s.date, week: s.week, weekday: s.weekday, startUnit: s.startUnit, endUnit: s.endUnit, startTime: s.startTime, endTime: s.endTime, room: s.room, teachers: [...s.teachers], kind: s.kind })),
      units: units.map((u) => ({ index: u.index, startTime: u.startTime, endTime: u.endTime }))
    };
  }
  function hhmm(n) {
    if (!Number.isInteger(n) || n < 0 || n > 2359 || n % 100 >= 60) fail("\u5B66\u6821\u8FD4\u56DE\u4E86\u65E0\u6CD5\u8BC6\u522B\u7684\u4E0A\u8BFE\u65F6\u95F4\u3002");
    return `${String(Math.floor(n / 100)).padStart(2, "0")}:${String(n % 100).padStart(2, "0")}`;
  }
  var clean = (v) => typeof v === "string" ? replaceC0(v, " ").trim() : "";
  var teacherNames = (list) => [...new Set((list || []).map((t) => {
    var _a, _b, _c, _d;
    return clean(((_a = t.person) == null ? void 0 : _a.nameZh) || ((_b = t.person) == null ? void 0 : _b.name) || ((_c = t.teacher) == null ? void 0 : _c.nameZh) || ((_d = t.teacher) == null ? void 0 : _d.name) || t.personName);
  }).filter(Boolean))];
  function normalizeTimetable({ courses: source, datum, layout, accountKey, semester: selectedSemester, now = Date.now() }) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const data = datum == null ? void 0 : datum.result;
    const rawUnits = (_a = layout == null ? void 0 : layout.result) == null ? void 0 : _a.courseUnitList;
    if (!object(source) || !Array.isArray(source.lessonIds) || !Array.isArray(source.lessons) || !Array.isArray(data == null ? void 0 : data.lessonList) || !Array.isArray(data == null ? void 0 : data.scheduleList) || !Array.isArray(rawUnits)) fail("\u5B66\u6821\u6CA1\u6709\u8FD4\u56DE\u5B8C\u6574\u8BFE\u8868\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u540E\u91CD\u8BD5\u3002");
    const sourceIds = source.lessonIds.map(String);
    const details = new Map(source.lessons.map((l) => [String(l.id), l]));
    if (new Set(sourceIds).size !== sourceIds.length || details.size !== sourceIds.length || data.lessonList.length !== sourceIds.length || data.lessonList.some((l) => !sourceIds.includes(String(l.id))) || new Set(data.lessonList.map((l) => String(l.id))).size !== sourceIds.length) fail("\u5B66\u6821\u8BFE\u7A0B\u6E05\u5355\u4E0D\u4E00\u81F4\uFF0C\u8BF7\u91CD\u8BD5\u540C\u6B65\u3002");
    const rawSemester = selectedSemester || ((_b = source.lessons[0]) == null ? void 0 : _b.semester);
    if (!rawSemester) fail("\u672A\u53D6\u5F97\u6240\u9009\u5B66\u671F\u4FE1\u606F\u3002");
    const semester = { id: String(rawSemester.id), name: clean(rawSemester.nameZh || rawSemester.name), startDate: rawSemester.startDate, endDate: rawSemester.endDate, weekCount: Math.ceil((Date.parse(rawSemester.endDate + "T00:00:00Z") - Date.parse(rawSemester.startDate + "T00:00:00Z") + 864e5) / 6048e5) };
    if (source.lessons.some((l) => l.semester && String(l.semester.id) !== semester.id)) fail("\u5B66\u6821\u8FD4\u56DE\u7684\u8BFE\u7A0B\u5B66\u671F\u4E0D\u4E00\u81F4\u3002");
    const units = rawUnits.map((u) => ({ index: u.indexNo, startTime: hhmm(u.startTime), endTime: hhmm(u.endTime) })).sort((a, b) => a.index - b.index);
    const courses = data.lessonList.map((l) => {
      var _a2, _b2, _c2;
      const d = details.get(String(l.id));
      return { id: String(l.id), code: clean(l.code || d.code), name: clean(l.courseName || ((_a2 = d.course) == null ? void 0 : _a2.nameZh)), credits: Number.isFinite((_b2 = d.course) == null ? void 0 : _b2.credits) ? d.course.credits : null, teachers: teacherNames(l.teacherAssignmentList || d.teacherAssignmentList), state: clean(l.scheduleState) || "UNKNOWN", published: ((_c2 = source.lessonId2Flag) == null ? void 0 : _c2[l.id]) === "publish" };
    });
    const unique = /* @__PURE__ */ new Map();
    for (const s of data.scheduleList) {
      const startTime = hhmm(s.startTime), endTime = hhmm(s.endTime);
      const startUnit = (_c = units.find((u) => u.startTime === startTime)) == null ? void 0 : _c.index;
      const endUnit = (_d = units.find((u) => u.endTime === endTime)) == null ? void 0 : _d.index;
      if (!startUnit || !endUnit) fail("\u5B66\u6821\u6392\u8BFE\u65F6\u95F4\u4E0E\u5F53\u524D\u4F5C\u606F\u8868\u4E0D\u4E00\u81F4\uFF0C\u8BF7\u6838\u5BF9\u540E\u91CD\u8BD5\u3002");
      const room = clean(((_e = s.room) == null ? void 0 : _e.nameZh) || ((_f = s.room) == null ? void 0 : _f.name) || s.customPlace) || null;
      const key = JSON.stringify([String(s.lessonId), String((_g = s.scheduleGroupId) != null ? _g : ""), s.date, startTime, endTime, room]);
      if (!unique.has(key)) unique.set(key, { id: "", courseId: String(s.lessonId), groupId: String((_h = s.scheduleGroupId) != null ? _h : ""), date: s.date, week: s.weekIndex, weekday: s.weekday, startUnit, endUnit, startTime, endTime, room, teachers: [], kind: clean(s.lessonType) || "UNKNOWN" });
      const teacher = clean(s.personName);
      if (teacher && !unique.get(key).teachers.includes(teacher)) unique.get(key).teachers.push(teacher);
    }
    const sessions = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startUnit - b.startUnit || a.courseId.localeCompare(b.courseId) || a.groupId.localeCompare(b.groupId) || (a.room || "").localeCompare(b.room || ""));
    const occurrences = /* @__PURE__ */ new Map();
    sessions.forEach((s) => {
      const key = `${s.courseId}:${s.groupId}:${s.date}:${s.startUnit}-${s.endUnit}`;
      const occurrence = occurrences.get(key) || 0;
      s.id = `${key}:${occurrence}`;
      occurrences.set(key, occurrence + 1);
    });
    return validateTimetable({ schemaVersion: 1, source: "cwnu-jwxt", importedAt: now, accountKey: String(accountKey), semester, currentWeek: Math.max(1, Math.min(semester.weekCount, Number(source.currentWeek) || 1)), courses, sessions, units });
  }

  // academic/collector.js
  var WEBVPN_ACADEMIC = "/https/513935263772404239354537256e68376b74a107323f47a0837f7923ef8ac463/student";
  function allowsPage(value) {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443") && (u.hostname === "jwxt.cwnu.edu.cn" && /^\/student\/for-std\/course-table\/?$/.test(u.pathname) || u.hostname === "webvpn.cwnu.edu.cn" && (u.pathname === WEBVPN_ACADEMIC + "/for-std/course-table" || u.pathname === WEBVPN_ACADEMIC + "/for-std/course-table/"));
    } catch (e) {
      return false;
    }
  }
  var result = { state: "idle" };
  var runId = 0;
  var response = () => JSON.stringify(result);
  function poll() {
    return response();
  }
  function pageConfiguration() {
    var _a;
    if (!allowsPage(location.href)) throw new Error("\u8BF7\u5148\u8FDB\u5165\u5B66\u6821\u7684\u5B66\u751F\u8BFE\u8868\u9875\u9762\u3002");
    const scripts = Array.from(document.scripts).filter((s) => !s.src).map((s) => s.textContent || "").filter((s) => s.includes("var schedules = []"));
    const source = scripts.join("\n");
    const biz = source.match(/\bvar\s+bizTypeId\s*=\s*(\d+)\s*;/);
    const person = source.match(/data\[['"]stdPersonId['"]\]\s*=\s*(\d+)\s*;/);
    const semesterId = (_a = document.querySelector("#allSemesters")) == null ? void 0 : _a.value;
    if (!biz || !person || !/^\d+$/.test(semesterId || "")) throw new Error("\u8BFE\u8868\u9875\u5C1A\u672A\u51C6\u5907\u5B8C\u6210\uFF0C\u8BF7\u7A0D\u540E\u70B9\u51FB\u91CD\u65B0\u8BFB\u53D6\u3002");
    const literal = source.match(/var\s+semesters\s*=\s*JSON\.parse\(\s*'((?:\\.|[^'\\])*)'\s*\)/);
    if (!literal || literal[1].includes('"') && /(?<!\\)"/.test(literal[1])) throw new Error("\u5B66\u6821\u5B66\u671F\u914D\u7F6E\u683C\u5F0F\u5DF2\u53D8\u5316\uFF0C\u8BF7\u66F4\u65B0\u9002\u914D\u3002");
    const semesters = JSON.parse(JSON.parse('"' + literal[1] + '"'));
    const semester = semesters.find((s) => String(s.id) === semesterId);
    if (!semester) throw new Error("\u65E0\u6CD5\u8BFB\u53D6\u6240\u9009\u5B66\u671F\u3002");
    return { bizTypeId: Number(biz[1]), personId: Number(person[1]), semesterId, semester };
  }
  function request(path, data, method = "GET") {
    return new Promise((resolve, reject) => {
      var _a;
      if (typeof ((_a = window.jQuery) == null ? void 0 : _a.ajax) !== "function") {
        reject(new Error("\u5B66\u6821\u8BFE\u8868\u52A0\u8F7D\u7EC4\u4EF6\u5C1A\u672A\u5C31\u7EEA\u3002"));
        return;
      }
      window.jQuery.ajax({
        url: "/student/" + path,
        type: method,
        dataType: "json",
        timeout: 15e3,
        ...method === "POST" ? { contentType: "application/json", data: JSON.stringify(data) } : { data },
        success(value) {
          resolve(value);
        },
        error(_xhr, status) {
          reject(new Error(status === "timeout" ? "\u8BFB\u53D6\u5B66\u6821\u8BFE\u8868\u8D85\u65F6\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002" : "\u672A\u80FD\u8BFB\u53D6\u5B66\u6821\u8BFE\u8868\uFF0C\u8BF7\u786E\u8BA4\u767B\u5F55\u4ECD\u6709\u6548\u540E\u91CD\u8BD5\u3002"));
        }
      });
    });
  }
  function start() {
    if (result.state === "loading") return response();
    const id = ++runId;
    result = { state: "loading" };
    (async () => {
      var _a;
      try {
        const config = pageConfiguration();
        const courses = await request("for-std/course-table/get-data", { bizTypeId: config.bizTypeId, semesterId: config.semesterId });
        if (!Array.isArray(courses.lessonIds) || !Number.isInteger(courses.timeTableLayoutId)) throw new Error("\u5B66\u6821\u672A\u8FD4\u56DE\u8BFE\u7A0B\u6E05\u5355\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u540E\u91CD\u8BD5\u3002");
        const [layout, datum] = await Promise.all([
          request("ws/schedule-table/timetable-layout", { timeTableLayoutId: courses.timeTableLayoutId }, "POST"),
          courses.lessonIds.length ? request("ws/schedule-table/datum", { lessonIds: courses.lessonIds, studentId: null, stdPersonId: config.personId, weekIndex: null }, "POST") : Promise.resolve({ result: { lessonList: [], scheduleList: [], scheduleGroupList: [] } })
        ]);
        if (id !== runId) return;
        if (!allowsPage(location.href) || ((_a = document.querySelector("#allSemesters")) == null ? void 0 : _a.value) !== config.semesterId) throw new Error("\u8BFB\u53D6\u671F\u95F4\u5207\u6362\u4E86\u5B66\u671F\uFF0C\u8BF7\u91CD\u65B0\u8BFB\u53D6\u3002");
        result = { state: "ready", data: normalizeTimetable({ courses, datum, layout, accountKey: String(config.personId), semester: config.semester }) };
      } catch (error) {
        if (id === runId) result = { state: "error", message: error instanceof Error ? error.message : "\u8BFE\u8868\u8BFB\u53D6\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002" };
      }
    })();
    return response();
  }
  function cancel() {
    runId++;
    result = { state: "idle" };
    return response();
  }
  function download() {
    if (result.state !== "ready") throw new Error("\u8BF7\u5148\u8BFB\u53D6\u8BFE\u8868\u3002");
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.data)], { type: "application/json" }));
    a.href = url;
    a.download = "cwnu-timetable-" + result.data.semester.id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3e4);
  }
  return __toCommonJS(collector_exports);
})();
