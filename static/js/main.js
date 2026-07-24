// main.js — 進入點：只負責初始化各模組
//
// 模組結構：
//   utils.js    共用工具（esc 跳脫、日期、Toast、身分證檢核…）
//   api.js      所有後端呼叫（其他模組不直接 fetch）
//   modal.js    共用提示視窗 showAlert
//   calendar.js 月曆與月份切換
//   booking.js  預約 Modal（班別 / 醫師 / 送出 / 自動預選）
//   lookup.js   查詢 / 取消預約
//   roster.js   醫師門診表
//   progress.js 看診進度表
//   clinic.js   診所標題 / 電話 / 地址
//   notice.js   進站公告

import { initCalendar } from "./calendar.js";
import { initBooking } from "./booking.js";
import { initLookup } from "./lookup.js";
import { initRoster } from "./roster.js";
import { initProgress } from "./progress.js";
import { initClinic } from "./clinic.js";
import { initNotice } from "./notice.js";

initBooking(); // 先初始化，月曆與門診表都會呼叫它開啟預約視窗
initCalendar();
initLookup();
initRoster();
initProgress();
initClinic();
initNotice();
