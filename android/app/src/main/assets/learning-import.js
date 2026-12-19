var CwnuLearningImport = (() => {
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

  // learning/collector.js
  var collector_exports = {};
  __export(collector_exports, {
    allowsPage: () => allowsPage,
    cancel: () => cancel,
    inspectPage: () => inspectPage,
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
    let result = "", start2 = 0;
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) >= 32) continue;
      result += value.slice(start2, i) + replacement;
      start2 = i + 1;
    }
    return result + value.slice(start2);
  }

  // learning/collector.js
  var HOME_HOST = "mooc2-ans.chaoxing.com";
  var LIST_HOST = "mooc1.chaoxing.com";
  var HOME_PATH = "/mooc2-ans/mycourse/stu";
  var LIST_PATH = "/mooc2/work/list";
  var TASK_PATH = "/mooc-ans/mooc2/work/task";
  var PREVIEW_PATH = "/mooc-ans/mooc2/work/preview";
  var clean = (value) => replaceC0(String(value || ""), " ").replace(/\s+/g, " ").trim();
  var id = (value) => typeof value === "string" && value.length > 0 && value.length <= 160 && !hasC0(value) && !value.includes(" ");
  function official(value) {
    try {
      const u = new URL(value);
      return u.protocol === "https:" && !u.username && !u.password && (!u.port || u.port === "443") ? u : null;
    } catch (e) {
      return null;
    }
  }
  function allowsPage(value) {
    const u = official(value);
    return !!u && (u.hostname === "i.chaoxing.com" && u.pathname === "/base" || u.hostname === "mooc1-1.chaoxing.com" && u.pathname === "/visit/interaction" || u.hostname === HOME_HOST && u.pathname === HOME_PATH || u.hostname === LIST_HOST && (u.pathname === LIST_PATH || u.pathname === PREVIEW_PATH));
  }
  function identity(url, home = false) {
    const fields = home ? ["courseid", "clazzid", "cpi"] : ["courseId", "classId", "cpi"];
    const values = fields.map((key) => url.searchParams.get(key));
    if (!values.every(id) || fields.some((key) => url.searchParams.getAll(key).length !== 1)) throw new Error("\u8BFE\u7A0B\u8EAB\u4EFD\u4FE1\u606F\u7F3A\u5931\u6216\u91CD\u590D\u3002");
    return { courseId: values[0], classId: values[1], accountKey: values[2] };
  }
  var same = (a, b) => a.courseId === b.courseId && a.classId === b.classId && a.accountKey === b.accountKey;
  function inspectPage(context2 = null, env = globalThis, auto2 = null) {
    var _a, _b, _c, _d;
    const { document, location } = env;
    if (!allowsPage(location.href)) return { state: "error", message: "\u8BF7\u8FDB\u5165\u5B66\u4E60\u901A\u8BFE\u7A0B\u6216\u4F5C\u4E1A\u5217\u8868\u3002" };
    if (document.readyState === "loading") return { state: "waiting" };
    const current = new URL(location.href);
    try {
      if (current.hostname === "i.chaoxing.com") {
        for (const frame of document.querySelectorAll("iframe[src]")) {
          const u = official(new URL(frame.getAttribute("src"), current.href).href);
          if ((u == null ? void 0 : u.hostname) === "mooc1-1.chaoxing.com" && u.pathname === "/visit/interaction") return { state: "navigate", url: u.href };
        }
        if (auto2 && !auto2.portalClicked) {
          const menu = document.querySelector("#first2165564");
          if (menu) {
            auto2.portalClicked = true;
            menu.click();
          }
        }
        return { state: "waiting" };
      }
      if (current.hostname === "mooc1-1.chaoxing.com") {
        if (!auto2) return { state: "waiting" };
        const list2 = document.querySelector("#courseList");
        if (!list2) return { state: "waiting" };
        const courses = [];
        const seen2 = /* @__PURE__ */ new Set();
        for (const item of list2.querySelectorAll("li[courseid][clazzid][personid]")) {
          if (item.getClientRects && !item.getClientRects().length) continue;
          const own2 = { courseId: item.getAttribute("courseid"), classId: item.getAttribute("clazzid"), accountKey: item.getAttribute("personid") };
          if (!Object.values(own2).every(id) || item.id !== `course_${own2.courseId}_${own2.classId}`) throw new Error("\u8BFE\u7A0B\u76EE\u5F55\u8EAB\u4EFD\u5B57\u6BB5\u65E0\u6548\u3002");
          const anchor = item.querySelector('.course-info > h3.inlineBlock > a.color1[href][target="_blank"]');
          const u = anchor && official(anchor.getAttribute("href"));
          if (!u || u.hostname !== "mooc1-1.chaoxing.com" || u.pathname !== "/mooc-ans/visit/stucoursemiddle" || !same(own2, identity(u, true))) throw new Error("\u8BFE\u7A0B\u76EE\u5F55\u94FE\u63A5\u4E0E\u8BFE\u7A0B\u4E0D\u5339\u914D\u3002");
          const key = `${own2.courseId}/${own2.classId}`;
          if (seen2.has(key)) throw new Error("\u8BFE\u7A0B\u76EE\u5F55\u5305\u542B\u91CD\u590D\u8BFE\u7A0B\u3002");
          seen2.add(key);
          courses.push({ ...own2, url: u.href });
        }
        if (!courses.length) return { state: "waiting" };
        if (courses.length > 500 || courses.some((c) => c.accountKey !== courses[0].accountKey)) throw new Error("\u8BFE\u7A0B\u76EE\u5F55\u8D26\u6237\u4E0D\u4E00\u81F4\u3002");
        return { state: "directory", data: { accountKey: courses[0].accountKey, courses } };
      }
      if (current.hostname === HOME_HOST) {
        const course = { ...identity(current, true), name: clean(document.title).slice(0, 300) };
        const frame = document.querySelector("#frame_content-zy");
        const raw = frame == null ? void 0 : frame.getAttribute("src");
        const u = raw ? official(new URL(raw, current.href).href) : null;
        if (u && u.hostname === LIST_HOST && u.pathname === LIST_PATH) {
          if (!same(course, identity(u))) throw new Error("\u8BFE\u7A0B\u4E3B\u9875\u4E0E\u4F5C\u4E1A\u5217\u8868\u4E0D\u5339\u914D\u3002");
          course.workListUrl = u.href;
        }
        if (auto2 && !course.workListUrl && !auto2.workClicked) {
          const tab = document.querySelector("#nav_20054");
          if (tab) {
            auto2.workClicked = true;
            tab.click();
          }
        }
        return { state: "context", data: course };
      }
      const own = identity(current);
      if (context2 && !same(own, context2)) throw new Error("\u5F53\u524D\u8BFE\u7A0B\u4E0E\u5BFC\u5165\u4E2D\u7684\u8BFE\u7A0B\u4E0D\u5339\u914D\u3002");
      if (current.pathname === PREVIEW_PATH) {
        const workId = current.searchParams.get("workId");
        if (!(context2 == null ? void 0 : context2.workId) || workId !== context2.workId || current.searchParams.getAll("workId").length !== 1) throw new Error("\u4F5C\u4E1A\u9884\u89C8\u8EAB\u4EFD\u4E0D\u5339\u914D\u3002");
        const title = clean((_a = document.querySelector("h2.mark_title")) == null ? void 0 : _a.textContent);
        if (!title || title !== context2.title) return { state: "metadata", data: { deadlineText: null, timeText: null } };
        for (const p of document.querySelectorAll(".detailsHead .infoHead > p")) {
          if (!/^作答时间\s*[:：]/.test(clean(p.textContent))) continue;
          const ems = p.querySelectorAll("em");
          const deadlineText = clean((_b = ems[1]) == null ? void 0 : _b.textContent);
          const timeText = clean(p.textContent);
          if (ems.length === 2 && deadlineText && deadlineText.length <= 80 && timeText.length <= 160) return { state: "metadata", data: { deadlineText, timeText } };
        }
        return { state: "metadata", data: { deadlineText: null, timeText: null } };
      }
      const list = document.querySelector(".task-list");
      if (!list) return { state: "waiting" };
      for (const [key, expected] of [["courseId", own.courseId], ["classId", own.classId], ["cpi", own.accountKey]]) {
        if (((_c = list.querySelector("#" + key)) == null ? void 0 : _c.value) !== expected) throw new Error("\u4F5C\u4E1A\u9875\u8EAB\u4EFD\u5B57\u6BB5\u4E0E\u5730\u5740\u4E0D\u5339\u914D\u3002");
      }
      if (((_d = list.querySelector("#status")) == null ? void 0 : _d.value) !== "0") throw new Error("\u8BF7\u5207\u6362\u5230\u201C\u5168\u90E8\u201D\u4F5C\u4E1A\u540E\u91CD\u65B0\u8BFB\u53D6\u3002");
      const page = document.querySelector("#page");
      if (page && (page.children.length > 0 || clean(page.textContent))) throw new Error("\u5F53\u524D\u5217\u8868\u5305\u542B\u5206\u9875\uFF0C\u4E0D\u80FD\u786E\u8BA4\u672C\u8BFE\u7A0B\u5DF2\u5168\u90E8\u8BFB\u53D6\u3002");
      const items = Array.from(document.querySelectorAll(".bottomList > ul > li[data]"));
      const counts = Array.from(document.querySelectorAll(".work-progress-box > span")).map((el) => clean(el.textContent)).map((t) => t.match(/^(\d+)\s*\/\s*(\d+)$/)).filter(Boolean);
      const emptyText = clean(list.textContent).includes("\u6682\u65E0\u4F5C\u4E1A");
      if (!counts.length && !items.length && !emptyText) return { state: "waiting" };
      if (!counts.length && items.length) throw new Error("\u672A\u53D6\u5F97\u4F5C\u4E1A\u603B\u6570\uFF0C\u65E0\u6CD5\u786E\u8BA4\u5B8C\u6574\u5217\u8868\u3002");
      const total = counts.length ? Number(counts[0][2]) : 0;
      if (counts.some((c) => Number(c[2]) !== total) || total > 1e3 || items.length !== total) throw new Error("\u4F5C\u4E1A\u603B\u6570\u4E0E\u5F53\u524D\u5217\u8868\u4E0D\u4E00\u81F4\uFF0C\u672A\u5B8C\u6210\u5BFC\u5165\u3002");
      if (!total && !emptyText) return { state: "waiting" };
      const seen = /* @__PURE__ */ new Set();
      const tasks = items.map((item) => {
        var _a2, _b2;
        const url = official(item.getAttribute("data"));
        if (!url || url.href.includes("#") || url.hostname !== LIST_HOST || url.pathname !== TASK_PATH || !same(own, identity(url)) || ["answerId", "enc"].some((key) => {
          var _a3;
          return url.searchParams.getAll(key).length !== 1 || !((_a3 = url.searchParams.get(key)) == null ? void 0 : _a3.trim());
        })) throw new Error("\u4F5C\u4E1A\u94FE\u63A5\u4E0E\u5F53\u524D\u8BFE\u7A0B\u4E0D\u5339\u914D\u3002");
        const workId = url.searchParams.get("workId");
        if (!id(workId) || url.searchParams.getAll("workId").length !== 1 || seen.has(workId)) throw new Error("\u4F5C\u4E1A\u6807\u8BC6\u7F3A\u5931\u6216\u91CD\u590D\u3002");
        seen.add(workId);
        const title = clean((_a2 = item.querySelector(".right-content > p.overHidden2")) == null ? void 0 : _a2.textContent);
        const statusText = clean((_b2 = item.querySelector("p.status")) == null ? void 0 : _b2.textContent);
        if (!title || title.length > 500 || !statusText || statusText.length > 100) throw new Error("\u4F5C\u4E1A\u6807\u9898\u6216\u72B6\u6001\u4E0D\u5B8C\u6574\u3002");
        return { id: workId, title, statusText, deadline: null, url: url.href };
      });
      return { state: "ready", data: {
        schemaVersion: 1,
        source: "chaoxing",
        accountKey: own.accountKey,
        collectedAt: (/* @__PURE__ */ new Date()).toISOString(),
        courses: [{ id: own.courseId, classId: own.classId, name: (context2 == null ? void 0 : context2.name) || `\u8BFE\u7A0B ${own.courseId}`, complete: true, tasks }]
      } };
    } catch (error) {
      return { state: "error", message: error instanceof Error ? error.message : "\u8BFB\u53D6\u5931\u8D25\u3002" };
    }
  }
  var context = null;
  var cancelled = false;
  var auto = null;
  function start(value = null) {
    context = value && "sync" in value ? value.course || null : value;
    auto = (value == null ? void 0 : value.sync) ? {} : null;
    cancelled = false;
    return poll();
  }
  function poll() {
    return JSON.stringify(cancelled ? { state: "idle" } : inspectPage(context, globalThis, auto));
  }
  function cancel() {
    cancelled = true;
    context = null;
    return JSON.stringify({ state: "idle" });
  }
  return __toCommonJS(collector_exports);
})();
