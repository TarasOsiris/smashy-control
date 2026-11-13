'use strict';
const $ = s => document.querySelector(s);
// BEGIN GENERATED ICONS — npm run icons; do not edit glyphs manually.
/* Lucide 1.72.0: https://lucide.dev
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
const icons = {
 "grid": "<rect width=\"7\" height=\"9\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"9\" x=\"14\" y=\"12\" rx=\"1\"/><rect width=\"7\" height=\"5\" x=\"3\" y=\"16\" rx=\"1\"/>",
 "layers": "<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>",
 "workflow": "<rect width=\"8\" height=\"8\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M7 11v4a2 2 0 0 0 2 2h4\"/><rect width=\"8\" height=\"8\" x=\"13\" y=\"13\" rx=\"2\"/>",
 "activity": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\"/>",
 "external": "<path d=\"M15 3h6v6\"/><path d=\"M10 14 21 3\"/><path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\"/>",
 "settings": "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
 "logout": "<path d=\"m16 17 5-5-5-5\"/><path d=\"M21 12H9\"/><path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/>",
 "shield": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>",
 "menu": "<path d=\"M4 5h16\"/><path d=\"M4 12h16\"/><path d=\"M4 19h16\"/>",
 "close": "<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>",
 "arrow": "<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>",
 "refresh": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>",
 "plus": "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>",
 "search": "<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>",
 "check": "<path d=\"M20 6 9 17l-5-5\"/>",
 "warn": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>",
 "server": "<rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\"/><rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\"/><line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\"/><line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\"/>",
 "star": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z\"/>",
 "users": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><path d=\"M16 3.128a4 4 0 0 1 0 7.744\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/>",
 "download": "<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>",
 "terminal": "<path d=\"m7 11 2-2-2-2\"/><path d=\"M11 13h4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/>",
 "globe": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>",
 "clock": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>",
 "lock": "<circle cx=\"12\" cy=\"16\" r=\"1\"/><rect x=\"3\" y=\"10\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M7 10V7a5 5 0 0 1 10 0v3\"/>",
 "heart": "<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/>",
 "pulse": "<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/><path d=\"M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27\"/>",
 "play": "<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>",
 "stop": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/>",
 "smartphone": "<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>",
 "commit": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><line x1=\"3\" x2=\"9\" y1=\"12\" y2=\"12\"/><line x1=\"15\" x2=\"21\" y1=\"12\" y2=\"12\"/>",
 "flask": "<path d=\"M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2\"/><path d=\"M6.453 15h11.094\"/><path d=\"M8.5 2h7\"/>",
 "calendar": "<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"M8 13h.01\"/><path d=\"M12 13h.01\"/><path d=\"M16 13h.01\"/><path d=\"M8 17h.01\"/><path d=\"M12 17h.01\"/><path d=\"M16 17h.01\"/>",
 "trash": "<path d=\"M10 11v6\"/><path d=\"M14 11v6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M3 6h18\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>",
 "edit": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>",
 "monitor": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>",
 "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2v2\"/><path d=\"M12 20v2\"/><path d=\"m4.93 4.93 1.41 1.41\"/><path d=\"m17.66 17.66 1.41 1.41\"/><path d=\"M2 12h2\"/><path d=\"M20 12h2\"/><path d=\"m6.34 17.66-1.41 1.41\"/><path d=\"m19.07 4.93-1.41 1.41\"/>",
 "moon": "<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\"/>",
 "sparkles": "<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/>",
 "bug": "<path d=\"M12 20v-9\"/><path d=\"M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z\"/><path d=\"M14.12 3.88 16 2\"/><path d=\"M21 21a4 4 0 0 0-3.81-4\"/><path d=\"M21 5a4 4 0 0 1-3.55 3.97\"/><path d=\"M22 13h-4\"/><path d=\"M3 21a4 4 0 0 1 3.81-4\"/><path d=\"M3 5a4 4 0 0 0 3.55 3.97\"/><path d=\"M6 13H2\"/><path d=\"m8 2 1.88 1.88\"/><path d=\"M9 7.13V6a3 3 0 1 1 6 0v1.13\"/>",
 "gauge": "<path d=\"m12 14 4-4\"/><path d=\"M3.34 19a10 10 0 1 1 17.32 0\"/>",
 "palette": "<path d=\"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z\"/><circle cx=\"13.5\" cy=\"6.5\" r=\".5\" fill=\"currentColor\"/><circle cx=\"17.5\" cy=\"10.5\" r=\".5\" fill=\"currentColor\"/><circle cx=\"6.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\"/><circle cx=\"8.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\"/>",
 "languages": "<path d=\"m5 8 6 6\"/><path d=\"m4 14 6-6 2-3\"/><path d=\"M2 5h12\"/><path d=\"M7 2h1\"/><path d=\"m22 22-5-10-5 10\"/><path d=\"M14 18h6\"/>",
 "dollar": "<path d=\"M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z\"/><path d=\"M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8\"/><path d=\"M12 18V6\"/>",
 "tag": "<path d=\"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\"/>",
 "code": "<path d=\"m16 18 6-6-6-6\"/><path d=\"m8 6-6 6 6 6\"/>",
 "testtube": "<path d=\"M21 7 6.82 21.18a2.83 2.83 0 0 1-3.99-.01a2.83 2.83 0 0 1 0-4L17 3\"/><path d=\"m16 2 6 6\"/><path d=\"M12 16H4\"/>",
 "book": "<path d=\"M12 5v16\"/><path d=\"M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z\"/>",
 "megaphone": "<path d=\"M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z\"/><path d=\"M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14\"/><path d=\"M8 6v8\"/>",
 "undo": "<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>",
 "rocket": "<path d=\"M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5\"/><path d=\"M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09\"/><path d=\"M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z\"/><path d=\"M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05\"/>",
 "chevron": "<path d=\"m6 9 6 6 6-6\"/>",
 "branch": "<path d=\"M15 6a9 9 0 0 0-9 9V3\"/><circle cx=\"18\" cy=\"6\" r=\"3\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/>",
 "apple": "<path d=\"M12 6.528V3a1 1 0 0 1 1-1h0\"/><path d=\"M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21\"/>",
 "package": "<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\"/><path d=\"M12 22V12\"/><polyline points=\"3.29 7 12 12 20.71 7\"/><path d=\"m7.5 4.27 9 5.15\"/>",
 "hammer": "<path d=\"m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9\"/><path d=\"m18 15 4-4\"/><path d=\"m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5\"/>",
 "trending": "<path d=\"M16 7h6v6\"/><path d=\"m22 7-8.5 8.5-5-5L2 17\"/>",
 "user": "<path d=\"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>",
 "apps": "<rect width=\"7\" height=\"7\" x=\"3\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"3\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"14\" y=\"14\" rx=\"1\"/><rect width=\"7\" height=\"7\" x=\"3\" y=\"14\" rx=\"1\"/>",
 "dbbackup": "<ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\"/><path d=\"M3 12a9 3 0 0 0 5 2.69\"/><path d=\"M21 9.3V5\"/><path d=\"M3 5v14a9 3 0 0 0 6.47 2.88\"/><path d=\"M12 12v4h4\"/><path d=\"M13 20a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5c-1.33 0-2.54.54-3.41 1.41L12 16\"/>",
 "circle": "<circle cx=\"12\" cy=\"12\" r=\"10\"/>",
 "circlecheck": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m16 9-5.5 5.5L8 12\"/>",
 "checks": "<path d=\"M18 6 7 17l-5-5\"/><path d=\"m22 10-7.5 7.5L13 16\"/>",
 "wrench": "<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z\"/>",
 "plane": "<path d=\"M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z\"/>",
 "repo": "<path d=\"M18 19a5 5 0 0 1-5-5v8\"/><path d=\"M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v5\"/><circle cx=\"13\" cy=\"12\" r=\"2\"/><circle cx=\"20\" cy=\"19\" r=\"2\"/>",
 "bot": "<path d=\"M12 8V4H8\"/><rect width=\"16\" height=\"12\" x=\"4\" y=\"8\" rx=\"2\"/><path d=\"M2 14h2\"/><path d=\"M20 14h2\"/><path d=\"M15 13v2\"/><path d=\"M9 13v2\"/>",
 "receipt": "<path d=\"M12 17V7\"/><path d=\"M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8\"/><path d=\"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z\"/>",
 "userplus": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><line x1=\"19\" x2=\"19\" y1=\"8\" y2=\"14\"/><line x1=\"22\" x2=\"16\" y1=\"11\" y2=\"11\"/>",
 "hourglass": "<path d=\"M5 22h14\"/><path d=\"M5 2h14\"/><path d=\"M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22\"/><path d=\"M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2\"/>",
 "userminus": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><line x1=\"22\" x2=\"16\" y1=\"11\" y2=\"11\"/>",
 "cancel": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m15 9-6 6\"/><path d=\"m9 9 6 6\"/>",
 "paddle": "<path d=\"M15.5 15.5c3-1.3 5.2-4.8 3-9s-6.6-5-10-3-5 6.8-2.7 10L3 18l3 3 4.5-3.8c1.8.6 3.5.1 5-1.7Z\"/><path d=\"m6 9 10 7\"/><circle cx=\"20\" cy=\"20\" r=\"2\"/>"
};
const icon = name => {
 const key=Object.hasOwn(icons,name)?name:'layers';
 return `<svg class="lucide lucide-${key}" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[key]}</svg>`;
};
// END GENERATED ICONS
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = v => new Intl.NumberFormat().format(Number(v || 0));
const time = v => v ? new Date(Number(v)).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}) : 'Not available';
const relative = v => { const m=Math.max(0,Math.floor((Date.now()-Number(v))/60000)); return m < 1 ? 'Just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m/60)}h ago` : `${Math.floor(m/1440)}d ago`; };
const names = {apps:'All apps',operations:'Operations',monitoring:'Monitoring',backups:'Backups',overview:'Overview',projects:'All projects',tennis:'Table Tennis Bot',settings:'Settings'};
function storageGet(kind,key) { try { return window[kind].getItem(key); } catch { return null; } }
function storageSet(kind,key,value) { try { if(value===null)window[kind].removeItem(key);else window[kind].setItem(key,value); } catch {} }
const state = {apps:null,changes:[],releases:[],releaseEvents:[],purchases:[],appsError:'',appPlatforms:null,platform:'all',appSlug:'',logFilter:'all',session:null,projects:null,bot:null,botError:'',syncError:'',page:'overview',query:'',group:'all',status:'all',favorites:false,sort:'pinned',view:storageGet('localStorage','project-view')==='grid'?'grid':'list',botTab:'overview',selected:null,dirty:false,recentAction:null};
let setupToken = new URLSearchParams(location.hash.slice(1)).get('setup') || storageGet('sessionStorage','owner-setup');
if (new URLSearchParams(location.hash.slice(1)).has('setup')) {
 storageSet('sessionStorage','owner-setup',setupToken);
 history.replaceState(null,'',location.pathname);
}
// A member invite link works like the owner setup link: the token leaves the address bar at once.
let inviteToken = new URLSearchParams(location.hash.slice(1)).get('invite') || storageGet('sessionStorage','member-invite');
if (new URLSearchParams(location.hash.slice(1)).has('invite')) {
 storageSet('sessionStorage','member-invite',inviteToken);
 history.replaceState(null,'',location.pathname);
}
/** The owner has the whole panel; members only the app log. */
function isOwner(){return !state.session?.role||state.session.role==='owner';}
let pendingConfirm = null;
let confirmBusy = false;
let toastTimer;
let refreshPromise = null;
let authEpoch = 0;
let detailGeneration = 0;
let extrasSequence = 0;
let logSequence = 0;
let detailLogs = '';
let logsLoaded = false;
let detailOpener=null;
let detailPage='';
function route() {
 const [page,query=''] = location.hash.slice(1).split('?');
 state.page = names[page]&&(isOwner()||page==='apps') ? page : 'apps';
 const params=new URLSearchParams(query);
 if(state.page==='projects') {
  state.query=params.get('q') || ''; state.group=params.get('group') || 'all';
  state.status=['running','attention'].includes(params.get('status'))?params.get('status'):'all';
  state.favorites=params.get('pinned')==='1'; state.sort=['name','status'].includes(params.get('sort'))?params.get('sort'):'pinned';
 }
 if(state.page==='apps'){state.appSlug=params.get('app')||'';state.logFilter=['releases','purchases'].includes(params.get('show'))?params.get('show'):'all';state.platform=/^[a-z]{2,10}$/.test(params.get('platform')||'')?params.get('platform'):'all';}
 if(state.page==='tennis')state.botTab=['claims','feedback','profiles'].includes(params.get('tab'))?params.get('tab'):'overview';
}
function projectsHref(overrides={}) {
 const f={...state,...overrides},p=new URLSearchParams();
 if(f.query)p.set('q',f.query);if(f.group!=='all')p.set('group',f.group);if(f.status!=='all')p.set('status',f.status);
 if(f.favorites)p.set('pinned','1');if(f.sort!=='pinned')p.set('sort',f.sort);
 return '#projects'+(p.size?'?'+p:'');
}
function saveFilters() {
 history.replaceState(null,'',projectsHref());
 document.querySelector('[data-page="projects"]').href=projectsHref();
}
function activeFilters() { return !!state.query || state.group!=='all' || state.status!=='all' || state.favorites; }
function resetFilters() {
 Object.assign(state,{query:'',group:'all',status:'all',favorites:false});saveFilters();render();$('#search')?.focus();
}
function isMobile() {return window.matchMedia ? window.matchMedia('(max-width: 700px)').matches : window.innerWidth<=700;}
function setMenu(open,restoreFocus=false) {
 open=!!open && isMobile();
 $('#sidebar').classList.toggle('open',open);document.body.classList.toggle('menu-open',open);
 $('#menu').setAttribute('aria-expanded',String(open));$('#nav-backdrop').hidden=!open;
 $('#sidebar').inert=isMobile()&&!open;$('.main-wrap').inert=open;
 if(open)$('#nav-close').focus();else if(restoreFocus)$('#menu').focus();
}
function endSession(message='') {
 delete document.body.dataset.role;
 authEpoch++;state.session=null;state.projects=null;state.bot=null;state.selected=null;state.dirty=false;state.saving=false;
 state.syncError='';state.botError='';state.apps=null;state.changes=[];state.releases=[];state.releaseEvents=[];state.purchases=[];state.appsError='';state.recentAction=null;state.securityCodes=null;state.enrollment=null;state.featureData=null;state.security=null;state.securityBusy=false;state.securityRetryUntil=0;
 detailGeneration++;detailLogs='';document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('#project-body').replaceChildren();$('#main').replaceChildren();$('#project-dialog-title').textContent='';$('#feature-dialog-body').replaceChildren();$('#confirm-text').textContent='';$('#confirm-error').textContent='';setMenu(false);
 renderAuth(false);if(message)toast(message,true);
}

function hydrate() {
 document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML=icon(e.dataset.icon); });
 document.querySelectorAll('[data-percent]').forEach(e => { e.style.height=`${Math.max(0,Math.min(100,Number(e.dataset.percent)))}%`; });
 document.querySelectorAll('[data-width]').forEach(e => { e.style.width=`${Math.max(0,Math.min(100,Number(e.dataset.width)))}%`; });
}
function toast(message,error=false) { $('#toast').textContent=message; $('#toast').classList.toggle('error',error); $('#toast').hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('#toast').hidden=true,error?8500:5000); }
async function api(path, options={}) {
 const method=options.method || 'GET';
 const headers={'Accept':'application/json',...options.headers};
 if(method!=='GET') { headers['X-Admin-Request']='1'; if(state.session?.csrf)headers['X-CSRF-Token']=state.session.csrf; headers['X-Request-ID']=crypto.randomUUID(); }
 let body=options.body;
 if(body && typeof body!=='string') { headers['Content-Type']='application/json'; body=JSON.stringify(body); }
 const response=await fetch(path,{...options,method,headers,body,credentials:'same-origin',signal:AbortSignal.timeout(40000)});
 if(!response.ok) {
  const problem=await response.json().catch(()=>({error:`Request failed (HTTP ${response.status}).`}));
  if(response.status===401 && state.session?.authenticated) {endSession('Your session expired. Sign in again to continue.');}
  const error=new Error(problem.error || `Request failed (HTTP ${response.status}).`);error.twoFactorRequired=problem.twoFactorRequired;error.retryAfter=Math.max(0,Number(response.headers.get('Retry-After'))||0);throw error;
 }
 if(options.binary)return response.blob();
 return response.json();
}
function renderAuth(setupRequired) {
 $('#shell').hidden=true; $('#auth').hidden=false;document.querySelector('[data-skip]').hidden=true;
 if(inviteToken&&!setupRequired){renderInvite();return;}
 const canSetup=setupRequired && !!setupToken;
 $('#auth').innerHTML=`<div class="auth-page"><section class="auth-form-side"><div class="auth-form-wrap"><span class="brand auth-brand"><span class="brand-mark">s<span>↗</span></span><span>smashy</span></span><h2>${canSetup?'Create your owner account.':setupRequired?'Owner setup required.':'Sign in'}</h2><p>${canSetup?'Create your owner account to start managing your projects. This setup link works once.':setupRequired?'Open the single-use owner setup link provided with your deployment to create your account.':''}</p>${!setupRequired || canSetup ? `<form id="auth-form" class="form"><label>Username<input name="username" autocomplete="username" placeholder="Your username" required minlength="3" maxlength="80" ${canSetup?'pattern="[A-Za-z0-9._@-]+"':''}></label><label>Password<input name="password" type="password" autocomplete="${canSetup?'new-password':'current-password'}" placeholder="${canSetup?'At least 14 characters':'Your password'}" minlength="${canSetup?14:1}" maxlength="256" required></label>${!canSetup?'<label id="login-code-wrapper" hidden>Authenticator or recovery code<input name="code" id="login-code" autocomplete="one-time-code" maxlength="80"></label>':''}${canSetup?'<p class="help">Use at least 14 characters. A password manager can create and save a strong password for you.</p><label>Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label>':''}<p class="field-error" id="auth-error" role="alert" hidden></p><button class="button primary" type="submit">${canSetup?'Create owner account':'Sign in'}${icon('arrow')}</button></form>${!canSetup?'<button class="text-link reset-link" id="recover-account">Forgot your password?</button>':''}`:''}</div></section></div>`;
 $('#auth-form')?.addEventListener('submit',async e=>{
  e.preventDefault(); const f=e.currentTarget; const b=f.querySelector('[type="submit"]');const values=new FormData(f);
  try { b.disabled=true; b.textContent=canSetup?'Creating account…':'Signing in…';$('#auth-error').hidden=true;
   if(canSetup && values.get('password')!==values.get('confirm'))throw new Error('Passwords do not match.');
   const signedIn=await api(canSetup?'/api/setup':'/api/login',{method:'POST',body:{username:values.get('username'),password:values.get('password'),token:setupToken || '',code:values.get('code')||''}});
   if(signedIn.codes){state.securityCodes=signedIn.codes;location.hash='settings';}
   setupToken=null;storageSet('sessionStorage','owner-setup',null);await boot();
  } catch(err) {if(err.twoFactorRequired){$('#login-code-wrapper').hidden=false;$('#login-code').required=true;$('#login-code').focus();}const error=$('#auth-error');if(error){error.textContent=err.message;error.hidden=false;error.tabIndex=-1;if(err.twoFactorRequired)$('#login-code').focus();else error.focus();}}
  finally {b.disabled=false;b.innerHTML=(canSetup?'Create owner account':'Sign in')+icon('arrow');}
 });
 enhancePasswords($('#auth')); hydrate();
}
function resources(){return state.projects?.resources || [];}
function display(r){return r.meta?.display_name || (r.bot ? 'Table Tennis Bot' : r.name);}
function running(r){return (r.status || '').startsWith('running');}
function attention(r){return !running(r)||(r.status || '').includes('unhealthy');}
function badge(r){const status=r.status || 'unknown';const label=status.includes('unhealthy')&&running(r)?'Unhealthy':running(r)?'Running':status.startsWith('exited')||status.startsWith('stopped')?'Stopped':status.split(':')[0];return `<span class="badge ${attention(r)?'stopped':running(r)?'':'unknown'}" title="${esc(status)}">${esc(label)}</span>`;}
function mark(r){if(r.bot)return `<span class="project-icon">${icon('paddle')}</span>`;const n=display(r); const color=/caption/i.test(n)?'purple':/tennis|tracker/i.test(n)?'blue':/screenshot/i.test(n)?'amber':'';return `<span class="project-icon ${color}">${esc(n.split(/[-\s]+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase())}</span>`;}
function domain(r){try{return r.url?new URL(r.url).host:r.type==='service'?'Docker service':'No public domain';}catch{return 'No public domain';}}
function heading(title,subtitle,actions=''){return `<section class="page-heading"><div><h1>${title}</h1>${subtitle?`<p>${subtitle}</p>`:''}</div><div class="heading-actions">${actions}</div></section>`;}
function refreshButton(){return `<button class="button" data-refresh>${icon('refresh')} Refresh</button>`;}
function stat(label,value,foot,ic,cls=''){const link=state.page==='overview'?({'Total projects':'#projects','Running':'#projects?status=running','Needs attention':'#projects?status=attention','Bot subscribers':'#tennis'}[label]):null;return `<${link?'a':'div'} ${link?`href="${link}"`:''} class="stat ${link?'stat-link':''}"><div class="stat-label">${label}${icon(ic)}</div><div class="stat-value">${value == null ? '—' : number(value)}</div><div class="stat-foot ${cls}">${foot}</div></${link?'a':'div'}>`;}
function empty(title,text,ic='layers'){return `<div class="empty">${icon(ic)}<strong>${esc(title)}</strong><p>${esc(text)}</p></div>`;}
function overview(){
 const all=resources(),live=all.filter(running),needs=all.filter(attention),bot=all.find(r=>r.bot),b=state.bot;
 return heading('Overview','',`${refreshButton()}<a href="https://coolify.tleskiv.xyz/projects" target="_blank" rel="noopener noreferrer" class="button primary">${icon('plus')} Add project</a>`)+
 `<div class="stats overview-stats">${stat('Total projects',all.length,`${state.projects.groups.length} Coolify project groups`,'layers')}${stat('Running',live.length,'Currently running in Coolify','check','green')}${stat('Needs attention',needs.length,needs.length?'Stopped or unhealthy resources':'All resources are running','warn',needs.length?'warn':'green')}${stat('Bot subscribers',b?.stats?.subscribedChats,b?`${number(b.stats.subscriptions)} player subscriptions`:'Bot connection unavailable','users')}</div>`+
 `<div class="overview-grid"><section><div class="section-heading"><div><h2>In focus</h2></div><span class="tiny-tag">PROJECT ADMIN</span></div>${bot?`<div class="card featured"><div class="feature-top">${mark(bot)}<div class="feature-title"><h3>Table Tennis Bot</h3><p>UTTF rankings, player subscriptions & alerts</p>${badge(bot)}</div><button class="icon-button" data-project="${esc(bot.uuid)}" aria-label="View bot project">${icon('external')}</button></div><div class="feature-summary"><div><strong>${b?number(b.stats.chats):'—'}</strong><small>Total chats</small></div><div><strong>${b?number(b.stats.active7d):'—'}</strong><small>Active in 7 days</small></div><div><strong>${b?number(b.stats.pendingClaims):'—'}</strong><small>Pending claims</small></div></div><div class="feature-footer"><span class="stack-tag">Kotlin / Ktor <span></span> SQLite <span></span> Telegram</span><a class="button small primary" href="#tennis">Manage bot ${icon('arrow')}</a></div></div>`:empty('Bot not found','Check your Coolify configuration.','paddle')}</section><section><div class="section-heading"><h2>Needs attention <span class="count-chip">${needs.length}</span></h2>${icon('warn')}</div><div class="card card-pad attention-list">${needs.length?needs.slice(0,3).map(r=>`<button class="attention-item button ghost" data-project="${esc(r.uuid)}">${icon('warn')}<span><h3>${esc(display(r))}</h3><p>${esc(r.status)} · ${esc(r.project)}</p></span></button>`).join(''):empty('Looking good','No stopped or unhealthy projects.','check')}</div></section></div>`+
 `<section><div class="section-heading"><div class="section-title-row"><h2>Your projects</h2><span class="count-chip">${all.length}</span></div><a href="#projects" class="text-link">View all projects ${icon('arrow')}</a></div>${projectTable([...all].sort((a,b)=>(b.meta?.favorite||0)-(a.meta?.favorite||0)).slice(0,5))}</section>`;
}
function favoriteButton(r){return `<button class="favorite ${r.meta?.favorite?'active':''}" data-favorite="${esc(r.uuid)}" aria-label="${r.meta?.favorite?'Unpin':'Pin'} ${esc(display(r))}" aria-pressed="${!!r.meta?.favorite}">${icon('star')}</button>`;}
function projectTable(items){if(!items.length)return `<div class="card">${empty('No projects match','Try a different search or filter.','search')}</div>`;return `<div class="card table-scroll"><table class="resource-table"><thead><tr><th scope="col">PROJECT</th><th scope="col">STATUS</th><th scope="col">TYPE</th><th scope="col">ENVIRONMENT</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${items.map(r=>`<tr class="resource-row" data-project="${esc(r.uuid)}"><td><div class="project-cell">${mark(r)}<div><strong><button class="project-name" data-project="${esc(r.uuid)}">${esc(display(r))}</button></strong><small>${esc(domain(r))}</small><small class="mobile-project-meta">${esc(r.project)} / ${esc(r.environment)}</small></div></div></td><td>${badge(r)}</td><td><span class="type-tag">${esc(r.bot?'Bot / Service':r.type==='application'?'Application':r.type==='service'?'Service':'Database')}</span></td><td>${esc(r.project)} <span class="muted">/ ${esc(r.environment)}</span></td><td><div class="table-actions">${favoriteButton(r)}<button class="icon-button" data-project="${esc(r.uuid)}" data-open-logs="1" aria-label="View logs for ${esc(display(r))}">${icon('terminal')}</button>${r.url?`<a class="icon-button" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(display(r))}">${icon('external')}</a>`:''}<button class="icon-button" data-project="${esc(r.uuid)}" aria-label="Manage ${esc(display(r))}">${icon('arrow')}</button></div></td></tr>`).join('')}</tbody></table></div>`;}
function filtered() {
 const items=resources().filter(r=>(!state.query || [display(r),r.name,r.url,r.description,r.project,r.meta?.note].join(' ').toLowerCase().includes(state.query.trim().toLowerCase())) && (state.group==='all'||r.project===state.group) && (state.status==='all'||(state.status==='running'?running(r):attention(r))) && (!state.favorites || r.meta?.favorite));
 return items.sort((a,b)=>{
  if(state.sort==='pinned'){const pinned=(b.meta?.favorite||0)-(a.meta?.favorite||0);if(pinned)return pinned;}
  if(state.sort==='status'){const needs=Number(attention(b))-Number(attention(a));if(needs)return needs;}
  return display(a).localeCompare(display(b),undefined,{sensitivity:'base',numeric:true});
 });
}
function projectResults() {
 const items=filtered();
 $('#project-results').innerHTML=!items.length?`<div class="card">${empty(!resources().length?'No projects yet':state.favorites?'No pinned projects match':'No projects match',resources().length?'Adjust your search or clear your filters to see more projects.':'Add a project in Coolify. It will appear here automatically.','search')}<div class="empty-action">${resources().length?'<button class="button" data-clear-filters>Clear filters</button>':'<a class="button primary" href="https://coolify.tleskiv.xyz/projects" target="_blank" rel="noopener noreferrer">Add a project</a>'}</div></div>`:state.view==='grid'?`<div class="cards-grid">${items.map(r=>`<article class="card resource-card" data-project="${esc(r.uuid)}"><div class="resource-card-top">${mark(r)}${favoriteButton(r)}</div><h3><button class="project-name" data-project="${esc(r.uuid)}">${esc(display(r))}</button></h3><p>${esc(domain(r))}</p><div class="resource-card-foot">${badge(r)}<button class="button small" data-project="${esc(r.uuid)}" data-open-logs="1">${icon('terminal')} Logs</button></div><p class="resource-group">${esc(r.project)} / ${esc(r.environment)}</p></article>`).join('')}</div>`:projectTable(items);
 $('#project-total').textContent=`${items.length} of ${resources().length} projects`;
 const summary=[];if(state.query)summary.push(`Search: “${state.query}”`);if(state.group!=='all')summary.push(state.group);if(state.status!=='all')summary.push(state.status==='running'?'Running':'Needs attention');if(state.favorites)summary.push('Pinned only');
 $('#filter-summary').textContent=summary.join(' · ');$('#clear-filters').hidden=!activeFilters();
 $('#favorites-filter').setAttribute('aria-pressed',String(state.favorites));$('#favorites-filter').classList.toggle('primary',state.favorites);
}
function projectsPage() {
 return heading('All projects','',`${refreshButton()}<a class="button primary" href="https://coolify.tleskiv.xyz/projects" target="_blank" rel="noopener noreferrer">${icon('plus')} Add project</a>`)+`<div class="toolbar project-toolbar"><label class="search"><span class="control-label">Search projects</span><span class="search-field">${icon('search')}<input id="search" placeholder="Name, domain or notes…" value="${esc(state.query)}" type="search" autocomplete="off"><kbd>/</kbd></span></label><label class="filter-control"><span class="control-label">Group</span><select id="group-filter"><option value="all">All groups</option>${state.projects.groups.map(g=>`<option value="${esc(g.name)}" ${state.group===g.name?'selected':''}>${esc(g.name)}</option>`).join('')}</select></label><label class="filter-control"><span class="control-label">Status</span><select id="status-filter"><option value="all">All statuses</option><option value="running" ${state.status==='running'?'selected':''}>Running</option><option value="attention" ${state.status==='attention'?'selected':''}>Needs attention</option></select></label><label class="filter-control"><span class="control-label">Sort by</span><select id="sort-filter"><option value="pinned" ${state.sort==='pinned'?'selected':''}>Pinned first</option><option value="name" ${state.sort==='name'?'selected':''}>Name A–Z</option><option value="status" ${state.sort==='status'?'selected':''}>Needs attention</option></select></label></div><div class="results-toolbar"><div class="results-summary"><span id="project-total" role="status" aria-live="polite" aria-atomic="true"></span><span id="filter-summary"></span><button class="text-link reset-link" id="clear-filters" data-clear-filters hidden>Clear filters</button></div><div class="view-controls"><button class="button" id="favorites-filter" aria-pressed="${state.favorites}">${icon('star')} Pinned</button><div class="toggle" role="group" aria-label="Project view"><button data-view="list" class="${state.view==='list'?'active':''}" aria-pressed="${state.view==='list'}">${icon('menu')}<span>List</span></button><button data-view="grid" class="${state.view==='grid'?'active':''}" aria-pressed="${state.view==='grid'}">${icon('grid')}<span>Grid</span></button></div></div></div><div id="project-results"></div>`;
}

function botPage(){
 const b=state.bot;
 const head=heading('Table Tennis Bot','',`${refreshButton()}<button class="button" id="bot-backup">${icon('download')} Database backup</button><a class="button primary" href="https://tt.smashyapps.com" target="_blank" rel="noopener noreferrer">Open site ${icon('external')}</a>`);
 if(!b)return head+`<div class="panel-note error">${icon('warn')}<span>${esc(state.botError || 'The bot is unavailable. Refresh to try again.')}</span></div>`;
 const s=b.stats;
 const stale=state.botError?`<div class="panel-note error">${icon('warn')}<span>Couldn’t refresh the bot. Showing its last available data. ${esc(state.botError)}</span><button class="button small" data-refresh>Retry</button></div>`:'';
 const tabs=`<div class="tabs" role="group" aria-label="Bot administration sections"><button data-bot-tab="overview" class="${state.botTab==='overview'?'active':''}">Overview</button><button data-bot-tab="claims" class="${state.botTab==='claims'?'active':''}">Profile claims <span class="count-chip">${number(s.pendingClaims)}</span></button><button data-bot-tab="profiles" class="${state.botTab==='profiles'?'active':''}">Verified profiles</button><button data-bot-tab="feedback" class="${state.botTab==='feedback'?'active':''}">Feedback</button></div>`;
 if(state.botTab==='claims')return head+stale+tabs+`<div class="section-heading"><div><h2>Pending profile claims</h2><p>Review requests to link a Telegram account to a player. Decisions notify the requester.</p></div></div>`+(b.claims.length?`<div class="card table-scroll"><table><thead><tr><th>REQUESTER</th><th>PLAYER</th><th>REQUESTED</th><th>DECISION</th></tr></thead><tbody>${b.claims.map(c=>`<tr><td>${esc(c.userLabel)}</td><td>${esc(c.playerName || c.playerId)}</td><td>${esc(time(c.created))}</td><td><div class="table-actions"><button class="button small" ${state.botError?'disabled title="Refresh the bot before reviewing claims"':''} data-claim="${c.id}" data-decision="reject">Reject</button><button class="button primary small" ${state.botError?'disabled title="Refresh the bot before reviewing claims"':''} data-claim="${c.id}" data-decision="approve">Approve</button></div></td></tr>`).join('')}</tbody></table></div>`:`<div class="card">${empty('You’re all caught up','No profile claims are waiting for review.','check')}</div>`);
 if(state.botTab==='profiles')return head+stale+tabs+profilesPanel(b.profiles||[]);
 if(state.botTab==='feedback')return head+stale+tabs+`<div class="section-heading"><div><h2>Latest feedback</h2><p>The latest 50 messages, sent by people using your bot. Reply directly to the sender through Telegram.</p></div></div><div class="feedback-list">${b.feedback.length?b.feedback.map(f=>`<article class="feedback-card"><div class="feedback-head"><strong>${esc(f.userLabel)}</strong><time>${esc(time(f.created))}</time></div><p>${esc(f.text)}</p><button class="button small" ${state.botError?'disabled title="Refresh the bot before replying"':''} data-feedback-reply="${f.id}">Reply</button></article>`).join(''):`<div class="card">${empty('No feedback yet','Messages from your bot’s users will appear here.','heart')}</div>`}</div>`;
 const days=b.dailyUsage || []; const max=Math.max(1,...days.map(d=>d.count));const usage=b.usage || [];const usageMax=Math.max(1,...usage.map(x=>x.count));
 return head+stale+tabs+`<div class="stats bot-stats">${stat('Total chats',s.chats,`${number(s.privateChats)} private · ${number(s.groupChats)} group`,'users')}${stat('Active · 7 days',s.active7d,`${number(s.active1d)} active in 24 hours`,'activity')}${stat('Subscriptions',s.subscriptions,`${number(s.subscribedChats)} subscribed chats`,'layers')}${stat('Ranked players',b.players,`${number(s.playersFollowed)} followed players`,'paddle')}${stat('Pending claims',s.pendingClaims,'Awaiting your review','shield',s.pendingClaims?'warn':'')}${stat('Alert queue',s.pending,'Waiting for delivery','clock')}</div><div class="bot-layout"><section class="card card-pad"><div class="section-heading"><div><h2>Bot activity</h2><p>Commands and button actions over the last 7 days · Kyiv time</p></div><span class="type-tag">7 DAYS</span></div>${days.some(d=>d.count)?`<div class="chart" role="img" aria-label="Daily bot interactions: ${esc(days.map(d=>`${d.day}: ${d.count}`).join(', '))}">${days.map(d=>`<div class="chart-column"><span>${number(d.count)}</span><div class="bar-space"><div class="bar" data-percent="${d.count/max*100}"></div></div><small>${esc(d.day.slice(5))}</small></div>`).join('')}</div>`:empty('No activity recorded this week','Admins’ own actions are excluded from usage totals.','activity')}<div class="detail-section"><h3>Most used features · 7 days</h3><div class="mini-list">${usage.length?usage.slice(0,6).map(u=>`<div><div class="mini-row"><span>${esc(u.event)}</span><span>${number(u.count)}</span></div><div class="mini-bar"><i data-width="${u.count/usageMax*100}"></i></div></div>`).join(''):empty('No features recorded','Usage appears as people interact with your bot.','activity')}</div></div></section><section><div class="card card-pad"><div class="section-heading"><h2>Service health</h2>${b.ready?'<span class="badge">Ready</span>':'<span class="badge stopped">Degraded</span>'}</div><div class="health-row"><span>Ranking refreshed</span><strong>${esc(b.lastRefresh || 'Waiting')}</strong></div><div class="health-row"><span>Version</span><code>${esc(b.version)}</code></div><div class="health-row"><span>Verified profiles</span><strong>${number(s.linkedChats)}</strong></div><div class="health-row"><span>Last daily backup</span><strong>${esc(b.lastBackup || 'Not available')}</strong></div><div class="health-row"><span>Storage</span><span>SQLite · persistent volume</span></div></div><div class="card card-pad detail-section"><div class="section-heading"><h2>Most followed players</h2></div>${b.popular.length?b.popular.slice(0,6).map(p=>`<div class="health-row"><span>${esc(p.name)}</span><strong>${number(p.followers)}</strong></div>`).join(''):empty('No subscriptions yet','Followed players will appear here.','users')}</div></section></div><p class="help detail-section">Admin activity is excluded from chat and usage statistics. Queue counts include all chats. Claims and feedback show up to the latest 50 items.</p>`;
}
function settingsPage(){return heading('Settings','',refreshButton())+`<div class="settings-grid"><section class="card card-pad"><div class="section-heading"><div><h2>Owner account</h2><p>Signed in as ${esc(state.session.owner)}. Password changes sign out your other sessions.</p></div>${icon('shield')}</div><form id="password-form" class="form"><label>Current password<input name="current" type="password" autocomplete="current-password" maxlength="256" required></label><label>New password<input name="password" type="password" autocomplete="new-password" minlength="14" maxlength="256" required placeholder="At least 14 characters"></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><label>Authenticator or recovery code (when enabled)<input name="code" autocomplete="one-time-code" maxlength="80"></label><p id="password-error" class="field-error" role="alert" hidden></p><button class="button primary" type="submit">Update password</button></form></section><section class="card card-pad"><div class="section-heading"><div><h2>Connections</h2></div>${icon('server')}</div><div class="health-row"><span>Coolify</span>${state.syncError?'<span class="badge stopped">Sync failed</span>':'<span class="badge">Connected</span>'}</div><div class="health-row"><span>Table Tennis Bot</span>${state.bot&&!state.botError?'<span class="badge">Connected</span>':'<span class="badge stopped">Unavailable</span>'}</div><div class="health-row"><span>Project discovery</span><span>Automatic</span></div><div class="health-row"><span>Database</span><span>SQLite</span></div><div class="health-row"><span>Account sessions</span><span>12 hours</span></div><div class="detail-section"><p class="help">New projects created in Coolify appear here automatically. To manage environment variables, domains or infrastructure settings, open the project in Coolify.</p><a class="button" href="https://coolify.tleskiv.xyz" target="_blank" rel="noopener noreferrer">Open Coolify ${icon('external')}</a></div></section></div>`;}
let renderedPage = '';
function enhancePasswords(root) {
 if(!root)return;
 root.querySelectorAll('input[type="password"]').forEach((input,i)=>{
  if(input.parentElement.classList.contains('password-field'))return;
  if(!input.id)input.id=`${input.form?.id || 'account'}-${input.name}-${i}`;
  const wrap=document.createElement('span');wrap.className='password-field';
  input.before(wrap);wrap.append(input);
  const button=document.createElement('button');button.type='button';button.className='password-toggle';
  button.dataset.password=input.id;button.setAttribute('aria-controls',input.id);button.setAttribute('aria-pressed','false');
  const name=input.name==='confirm'?'confirmation password':input.name==='current'?'current password':'password';
  button.dataset.passwordName=name;button.setAttribute('aria-label',`Show ${name}`);button.textContent='Show';wrap.append(button);
 });
}
function syncNotice() {
 if(!state.syncError)return '';
 return `<div class="panel-note error sync-notice" role="status">${icon('warn')}<div><strong>Projects couldn’t be refreshed</strong><p>${state.projects?`Showing the last successful update from ${esc(time(state.projects.updatedAt))}. `:''}${esc(state.syncError)}</p></div><button class="button small" data-refresh>Retry</button></div>`;
}
function render() {
 if(!state.session?.authenticated)return;
 const main=$('#main'),samePage=renderedPage===state.page,active=document.activeElement;
 const focusId=samePage&&main.contains(active)?active.id:null;
 const selection=focusId&&typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
 const drafts=samePage?Array.from(main.querySelectorAll('form input[name],form textarea[name]')).map(e=>({form:e.form.id,name:e.name,value:e.value})):[];
 $('#crumb').textContent=names[state.page];document.title=`${names[state.page]} — Smashy Control`;
 document.querySelectorAll('[data-page]').forEach(e=>{const current=e.dataset.page===state.page;e.classList.toggle('active',current);e.dataset.active=String(current);if(current)e.setAttribute('aria-current','page');else e.removeAttribute('aria-current');});
 document.querySelector('[data-page="projects"]').href=projectsHref();
 $('#nav-count').textContent=resources().length;
 let content;
 if(['operations','monitoring','backups'].includes(state.page)){content=syncNotice()+featurePage();}
 else if(state.page==='apps')content=appsPage();
 else if(!state.projects&&state.page!=='settings')content=heading('Coolify is unavailable','Try reconnecting.',refreshButton())+syncNotice();
 else {
  content=state.page==='overview'?overview():state.page==='projects'?projectsPage():state.page==='tennis'?botPage():settingsPage();
  content=syncNotice()+content;
  if(state.page==='overview'&&state.botError)content=`<div class="panel-note error" role="status">${icon('warn')}<span>Bot data is unavailable or out of date. <a class="text-link" href="#tennis">Check the bot connection ${icon('arrow')}</a></span></div>`+content;
 }
 main.innerHTML=content;renderedPage=state.page;updateAppsChrome();
 if(state.page==='projects'&&state.projects){
  projectResults();
  $('#search').addEventListener('input',e=>{state.query=e.target.value;saveFilters();projectResults();});
  for(const [id,key] of [['group-filter','group'],['status-filter','status'],['sort-filter','sort']])$('#'+id).addEventListener('change',e=>{state[key]=e.target.value;saveFilters();projectResults();});
 }
 if(state.page==='settings')main.insertAdjacentHTML('beforeend',securityPanel());
 for(const d of drafts){const form=document.getElementById(d.form),input=form?.elements.namedItem(d.name);if(input)input.value=d.value;}
 $('#password-form')?.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type="submit"]'),error=$('#password-error'),d=new FormData(f);b.disabled=true;b.textContent='Updating…';error.hidden=true;
  try {if(d.get('password')!==d.get('confirm'))throw new Error('Passwords do not match.');await api('/api/password',{method:'POST',body:{current:d.get('current'),password:d.get('password'),code:d.get('code')||''}});state.session=await api('/api/session');f.reset();toast('Password updated. Other sessions have been signed out.');}
  catch(err){error.textContent=err.message;error.hidden=false;error.tabIndex=-1;error.focus();}finally{b.disabled=false;b.textContent='Update password';}
 });
 enhancePasswords(main);hydrate();loadFeaturePage();
 if(focusId){const target=document.getElementById(focusId);target?.focus({preventScroll:true});if(selection&&target?.setSelectionRange)target.setSelectionRange(...selection);}
 document.querySelectorAll('[data-refresh]').forEach(b=>{b.disabled=!!state.syncing;b.setAttribute('aria-busy',String(!!state.syncing));});
}
async function refresh(force=true) {
 if(refreshPromise?.epoch===authEpoch)return refreshPromise.promise;
 const epoch=authEpoch;state.syncing=true;
 document.querySelectorAll('[data-refresh]').forEach(b=>{b.disabled=true;b.setAttribute('aria-busy','true');});
 const promise=(async()=>{
  const skip=Promise.resolve(null),owner=isOwner();
  const [projects,bot,apps]=await Promise.allSettled([owner?api(`/api/projects${force?'?refresh=1':''}`):skip,owner?api('/api/bot'):skip,loadApps()]);
  if(epoch!==authEpoch||!state.session?.authenticated)return false;
  if(projects.status==='fulfilled'){state.projects=projects.value;state.syncError='';}else state.syncError=projects.reason.message;
  if(bot.status==='fulfilled'){state.bot=bot.value;state.botError='';}else state.botError=bot.reason.message;
     if(apps.status==='fulfilled'){applyApps(apps.value);state.appsError='';}else state.appsError=apps.reason.message;
  state.syncing=false;refreshPromise=null;render();updateDetailStatus();
  return !state.syncError&&!state.botError&&!state.appsError;
 })();
 refreshPromise={epoch,promise};return promise;
}
function navigate() {
 if(!state.session?.authenticated)return;
 const previous=state.page;route();setMenu(false);render();
 if(previous!==state.page)$('#main').focus({preventScroll:true});
}
function confirmAction(title,text,label,action,danger=false) {
 if(confirmBusy)return;
 $('#confirm-title').textContent=title;$('#confirm-text').textContent=text;
 const button=$('#confirm-yes');button.textContent=label;button.className=`button ${danger?'danger':'primary'}`;button.hidden=false;button.disabled=false;
 $('#confirm-error').hidden=true;$('#confirm-icon').innerHTML=icon(danger?'warn':'refresh');pendingConfirm=action;
 $('#confirm-dialog').showModal();$('#confirm-dialog [data-close]').focus();
}
function requestCloseProject(next) {
 if(state.saving){toast('Saving your changes. Please wait a moment.');return;}
 const close=()=>{state.dirty=false;$('#project-dialog').close();if(next)next();};
 if(state.dirty)confirmAction('Discard unsaved changes?','Your display name or project notes haven’t been saved. Go back to save them, or discard these edits.','Discard changes',close,true);
 else close();
}
function projectControls(r) {
 if(!r.canControl)return '<p class="panel-note">Manage this admin panel directly in Coolify to keep this workspace available.</p>';
 return `<div class="action-row">${!running(r)?`<button class="button primary" data-control="start">${icon('play')} Start project</button>`:`<button class="button" data-control="restart">${icon('refresh')} Restart</button>`}${r.type==='application'?`<button class="button" data-control="deploy">${icon('layers')} Redeploy</button>`:''}${running(r)?`<button class="button danger" data-control="stop">${icon('stop')} Stop project</button>`:''}</div>`;
}
function updateDetailStatus() {
 if(!$('#project-dialog').open)return;
 const r=resources().find(x=>x.uuid===state.selected);if(!r)return;
 $('#detail-status').innerHTML=badge(r);$('#project-controls').innerHTML=projectControls(r);
 const note=$('#action-notice'),recent=state.recentAction;
 if(note&&recent?.uuid===r.uuid){note.hidden=false;note.innerHTML=`${icon('clock')}<div><strong>${esc(recent.action)} requested ${esc(relative(recent.at))}</strong><p>Current status: ${badge(r)}. Coolify accepted the request. Refresh for the latest status.</p></div><button class="button small" data-refresh>Refresh</button>`;}
}
function switchDetailTab(tab,focus=false) {
 document.querySelectorAll('[data-detail-tab]').forEach(b=>{const active=b.dataset.detailTab===tab;b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;b.classList.toggle('active',active);if(active&&focus)b.focus();});
 document.querySelectorAll('[data-detail-panel]').forEach(p=>p.hidden=p.dataset.detailPanel!==tab);
 if(tab==='logs'&&!logsLoaded)loadLogs();
}
function renderLogs() {
 const query=$('#log-search')?.value.trim().toLowerCase()||'';
 const all=detailLogs?detailLogs.split('\n'):[],visible=query?all.filter(line=>line.toLowerCase().includes(query)):all;
 $('#logs').textContent=visible.length?visible.join('\n'):query?'No log lines match your search.':'This container has no log output yet.';
 $('#log-count').textContent=`${visible.length} of ${all.length} lines`;
 $('#copy-logs').disabled=!visible.length;
}
async function loadLogs() {
 const generation=detailGeneration,sequence=++logSequence,uuid=state.selected;
 const button=$('#load-logs'),output=$('#logs'),error=$('#log-error');if(!button)return;
 button.disabled=true;button.innerHTML=`<span class="spinner"></span> Loading…`;output.setAttribute('aria-busy','true');error.hidden=true;
 if(!logsLoaded)output.textContent='Loading recent log lines…';
 try {
  const result=await api(`/api/projects/${uuid}/logs?container=${encodeURIComponent($('#log-container')?.value||'')}`);
  if(generation!==detailGeneration||sequence!==logSequence)return;
  detailLogs=result.logs||'';logsLoaded=true;renderLogs();$('#log-updated').textContent=`Loaded ${time(Date.now())}`;
 }catch(err){if(generation!==detailGeneration||sequence!==logSequence)return;error.textContent=err.message;error.hidden=false;if(!logsLoaded)output.textContent='Logs are unavailable. Use Refresh logs to try again.';}
 finally {if(generation===detailGeneration&&sequence===logSequence){button.disabled=false;button.innerHTML=`${icon('refresh')} Refresh logs`;output.setAttribute('aria-busy','false');}}
}
async function showProject(uuid,tab='overview') {
 const r=resources().find(x=>x.uuid===uuid);if(!r)return;
 detailOpener=document.activeElement;detailPage=state.page;state.selected=uuid;state.dirty=false;state.saving=false;detailGeneration++;detailLogs='';logsLoaded=false;
 $('#project-dialog-title').textContent=display(r);
 $('#project-body').innerHTML=`<div class="detail-pills"><span id="detail-status">${badge(r)}</span><span class="type-tag">${esc(r.type)}</span><span class="type-tag">${esc(r.project)} / ${esc(r.environment)}</span></div><div class="detail-links">${r.url?`<a class="button" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Open site ${icon('external')}</a>`:''}<a class="button" href="${esc(r.dashboard)}" target="_blank" rel="noopener noreferrer">Open in Coolify ${icon('external')}</a>${r.bot?'<a class="button primary" href="#tennis" data-close="project-dialog">Manage bot</a>':''}</div><div class="tabs detail-tabs" role="tablist" aria-label="Project sections"><button id="detail-tab-overview" data-detail-tab="overview" role="tab" aria-controls="detail-overview">Overview</button><button id="detail-tab-logs" data-detail-tab="logs" role="tab" aria-controls="detail-logs">${icon('terminal')} Logs</button></div><section id="detail-overview" data-detail-panel="overview" role="tabpanel" aria-labelledby="detail-tab-overview"><p class="help">${esc(r.description||'Manage this project and keep useful context for next time.')}</p><section class="detail-section"><h3>Project controls</h3><p class="help">${r.type==='service'?'Actions apply to all containers in this service.':'Actions apply to this project.'} You’ll confirm before anything changes.</p><div id="project-controls">${projectControls(r)}</div><div id="action-notice" class="panel-note action-notice" role="status" hidden></div></section><section class="detail-section"><h3>Workspace details</h3><form id="meta-form" class="form"><label>Display name<input name="display_name" maxlength="80" value="${esc(r.meta?.display_name)}" placeholder="${esc(r.name)}"></label><label>Project notes<textarea name="note" maxlength="2000" placeholder="Useful links, reminders, and context…">${esc(r.meta?.note)}</textarea></label><p id="meta-error" class="field-error" role="alert" hidden></p><div class="save-row"><button class="button primary" type="submit" disabled>Save changes</button><span id="save-status" class="help" role="status">All changes saved</span></div></form></section></section><section id="detail-logs" data-detail-panel="logs" role="tabpanel" aria-labelledby="detail-tab-logs" hidden><div class="section-heading"><div><h3>Container logs</h3><p>Latest 150 lines. Log access is recorded in your activity log.</p></div><button class="button small" id="load-logs">${icon('refresh')} Refresh logs</button></div>${r.containers.length>1?`<label class="filter-control log-container"><span class="control-label">Container</span><select id="log-container">${r.containers.map(c=>`<option value="${esc(c.uuid)}">${esc(c.name)}</option>`).join('')}</select></label>`:''}<div class="log-toolbar"><label class="search"><span class="sr-only">Filter log lines</span><span class="search-field">${icon('search')}<input id="log-search" type="search" placeholder="Filter log lines…"></span></label><button class="button small" id="copy-logs" disabled>Copy visible logs</button></div><p id="log-error" class="field-error" role="alert" hidden></p><pre class="logs" id="logs" tabindex="0" aria-label="Container log output"></pre><div class="log-meta"><span id="log-count" role="status"></span><span id="log-updated"></span></div></section>`;
 const form=$('#meta-form'),save=form.querySelector('[type="submit"]'),generation=detailGeneration;
 form.addEventListener('input',()=>{
  const current=resources().find(x=>x.uuid===uuid)||r;
  state.dirty=form.elements.display_name.value!==(current.meta?.display_name||'') || form.elements.note.value!==(current.meta?.note||'');
  save.disabled=!state.dirty;$('#save-status').textContent=state.dirty?'Unsaved changes':'All changes saved';
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();const d=new FormData(form),error=$('#meta-error');save.disabled=true;save.textContent='Saving…';error.hidden=true;state.saving=true;
  form.querySelectorAll('input,textarea').forEach(e=>e.readOnly=true);
  try {
   const current=resources().find(x=>x.uuid===uuid)||r;
   const meta={display_name:d.get('display_name').trim(),note:d.get('note').trim(),favorite:!!current.meta?.favorite};
   await api(`/api/projects/${uuid}/metadata`,{method:'POST',body:meta});if(generation!==detailGeneration)return;
   current.meta={...meta,favorite:meta.favorite?1:0};form.elements.display_name.value=meta.display_name;form.elements.note.value=meta.note;state.dirty=false;$('#project-dialog-title').textContent=display(current);$('#save-status').textContent='Changes saved';render();toast('Project details saved.');
  }catch(err){if(generation===detailGeneration){error.textContent=err.message;error.hidden=false;save.disabled=false;}}
  finally {if(generation===detailGeneration){state.saving=false;save.textContent='Save changes';form.querySelectorAll('input,textarea').forEach(e=>e.readOnly=false);}}
 });
 $('#load-logs').addEventListener('click',loadLogs);$('#log-search').addEventListener('input',renderLogs);
 $('#log-container')?.addEventListener('change',()=>{detailLogs='';logsLoaded=false;$('#copy-logs').disabled=true;loadLogs();});
 $('#copy-logs').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#logs').textContent);toast('Visible log lines copied.');}catch{toast('Copy is unavailable. Select the log text to copy it.',true);}});
 installProjectExtras();void loadProjectExtras(uuid,generation);
 hydrate();if(!$('#project-dialog').open)$('#project-dialog').showModal();switchDetailTab(tab);updateDetailStatus();
}
$('#project-dialog').addEventListener('cancel',e=>{e.preventDefault();requestCloseProject();});
$('#project-dialog').addEventListener('close',()=>{const uuid=state.selected;state.selected=null;state.dirty=false;detailGeneration++;if(state.session?.authenticated&&state.page===detailPage){const target=detailOpener?.isConnected&&detailOpener!==document.body?detailOpener:document.querySelector(`button[data-project="${uuid}"]`);target?.focus({preventScroll:true});}});
$('#confirm-yes').addEventListener('click',async()=>{
 if(!pendingConfirm||confirmBusy)return;
 const action=pendingConfirm,button=$('#confirm-yes'),cancel=$('#confirm-dialog [data-close]'),label=button.textContent;
 confirmBusy=true;button.disabled=true;button.textContent='Working…';cancel.disabled=true;$('#confirm-error').hidden=true;$('#confirm-dialog').setAttribute('aria-busy','true');
 try {await action();$('#confirm-dialog').close();}
 catch(err){if(state.session?.authenticated){$('#confirm-error').textContent=err.message+' Refresh the project’s status before trying the action again.';$('#confirm-error').hidden=false;button.hidden=true;pendingConfirm=null;}}
 finally {confirmBusy=false;button.disabled=false;button.textContent=label;cancel.disabled=false;$('#confirm-dialog').setAttribute('aria-busy','false');}
});
$('#confirm-dialog').addEventListener('cancel',e=>{if(confirmBusy)e.preventDefault();});
$('#confirm-dialog').addEventListener('close',()=>{pendingConfirm=null;});
$('#menu').addEventListener('click',()=>setMenu(!$('#sidebar').classList.contains('open')));
$('#nav-close').addEventListener('click',()=>setMenu(false,true));$('#nav-backdrop').addEventListener('click',()=>setMenu(false,true));
window.matchMedia?.('(max-width: 700px)').addEventListener('change',()=>setMenu(false));
$('#logout').addEventListener('click',async()=>{try{await api('/api/logout',{method:'POST'});endSession();}catch(err){toast(err.message,true);}});
window.addEventListener('beforeunload',e=>{if(state.dirty){e.preventDefault();e.returnValue='';}});
function focusSearch() {
 if(!state.session?.authenticated||document.querySelector('dialog[open]'))return;
 if(state.page!=='projects'){location.hash=projectsHref();setTimeout(()=>$('#search')?.focus(),0);}else $('#search')?.focus();
}
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('button,a,[data-project]');if(!t)return;
 if(t.disabled)return;
 if(t.dataset.close){
  e.preventDefault();if(t.dataset.close==='project-dialog')requestCloseProject(t.tagName==='A'?()=>location.hash=t.hash:undefined);
  else if(!confirmBusy)$('#'+t.dataset.close).close();return;
 }
 if(t.dataset.skip!==undefined){e.preventDefault();$('#main').focus();return;}
 if(t.dataset.page){setMenu(false);if(t.hash===location.hash)$('#main').focus();}
 try {
  if(t.dataset.password){e.preventDefault();const input=document.getElementById(t.dataset.password),show=input.type==='password';input.type=show?'text':'password';t.textContent=show?'Hide':'Show';t.setAttribute('aria-pressed',String(show));t.setAttribute('aria-label',`${show?'Hide':'Show'} ${t.dataset.passwordName}`);return;}
  if(t.id==='global-search'){focusSearch();return;}
  if(t.id==='retry-connection'){t.disabled=true;await boot();return;}
  if(t.dataset.clearFilters!==undefined){resetFilters();return;}
  if(t.dataset.detailTab){switchDetailTab(t.dataset.detailTab);return;}
  if(t.dataset.refresh!==undefined){const ok=await refresh();if(state.session?.authenticated)toast(ok?'Workspace refreshed.':'Some services could not be refreshed. Your last data is still available.',!ok);return;}
  if(t.dataset.favorite){
   const r=resources().find(x=>x.uuid===t.dataset.favorite);t.disabled=true;await api(`/api/projects/${r.uuid}/metadata`,{method:'POST',body:{...r.meta,favorite:!r.meta.favorite}});r.meta.favorite=r.meta.favorite?0:1;
   const favorite=r.meta.favorite;if(state.page==='projects'){projectResults();document.querySelector(`[data-favorite="${r.uuid}"]`)?.focus();}else render();toast(favorite?'Project pinned. Find it with the Pinned filter.':'Project unpinned.');return;
  }
  if(t.dataset.project){await showProject(t.dataset.project,t.dataset.openLogs?'logs':'overview');return;}
  if(t.dataset.view){state.view=t.dataset.view;storageSet('localStorage','project-view',state.view);render();document.querySelector(`[data-view="${state.view}"]`).focus();return;}
  if(t.id==='favorites-filter'){state.favorites=!state.favorites;saveFilters();projectResults();return;}
  if(t.dataset.botTab){state.botTab=t.dataset.botTab;history.replaceState(null,'','#tennis'+(state.botTab==='overview'?'':'?tab='+state.botTab));render();document.querySelector(`[data-bot-tab="${state.botTab}"]`).focus();return;}
  if(t.dataset.control){
   const r=resources().find(x=>x.uuid===state.selected),action=t.dataset.control,label=action==='deploy'?'Redeploy':action[0].toUpperCase()+action.slice(1);
   confirmAction(`${label} ${display(r)}?`,action==='stop'?'This takes the project offline until you start it again. Its persistent data is kept.':action==='deploy'?'Deploys the application from its configured source. It may briefly be unavailable.':'The project may briefly be unavailable. Persistent data is kept.',label,async()=>{
    const result=await api(`/api/projects/${r.uuid}/actions/${action}`,{method:'POST'});
    state.recentAction={uuid:r.uuid,action:label,at:Date.now()};updateDetailStatus();toast(result.message);void refresh();
   },action==='stop');return;
  }
  if(t.dataset.claim){const id=Number(t.dataset.claim),decision=t.dataset.decision;confirmAction(`${decision==='approve'?'Approve':'Reject'} this profile claim?`,'This updates the player link and notifies the requester through Telegram.',decision==='approve'?'Approve claim':'Reject claim',async()=>{await api(`/api/bot/claims/${id}/${decision}`,{method:'POST'});toast('Claim decision saved.');void refresh();},decision==='reject');return;}
  if(t.id==='bot-backup'){confirmAction('Download a bot database backup?','Creates a consistent snapshot of bot data, subscriptions and settings. Keep the downloaded file private.','Download backup',async()=>{const blob=await api('/api/bot/backup',{method:'POST',binary:true}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`table-tennis-${new Date().toISOString().slice(0,10)}.db`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);toast('Database backup downloaded.');});return;}
 }catch(err){if(state.session?.authenticated)toast(err.message,true);if(t.tagName==='BUTTON')t.disabled=false;}
});
document.addEventListener('keydown',e=>{
 if($('#sidebar').classList.contains('open')){
  if(e.key==='Escape'){e.preventDefault();setMenu(false,true);return;}
  if(e.key==='Tab'){const controls=Array.from($('#sidebar').querySelectorAll('a,button:not([disabled])'));const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}return;
 }
 if(e.target.matches?.('[data-detail-tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();switchDetailTab(e.key==='Home'?'overview':e.key==='End'?'history':nextDetailTab(e.target.dataset.detailTab,e.key),true);return;}
 const shortcut=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k';
 if(shortcut || (e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!document.activeElement.isContentEditable)){
  if(state.session?.authenticated&&!document.querySelector('dialog[open]')){e.preventDefault();focusSearch();}
 }
});
window.addEventListener('hashchange',navigate);
function renderInvite(){
 $('#shell').hidden=true;$('#auth').hidden=false;document.querySelector('[data-skip]').hidden=true;
 $('#auth').innerHTML=`<div class="auth-page"><section class="auth-form-side"><div class="auth-form-wrap"><span class="brand auth-brand"><span class="brand-mark">s<span>↗</span></span><span>smashy</span></span><h2>Choose your password</h2><p class="help">This invite works once. You'll sign in with your email address.</p><form id="invite-form" class="form"><label>Password<input name="password" type="password" autocomplete="new-password" minlength="14" maxlength="256" required placeholder="At least 14 characters"></label><label>Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><p class="field-error" id="invite-error" role="alert" hidden></p><button class="button primary" type="submit">Create account</button></form></div></section></div>`;
 $('#invite-form').addEventListener('submit',async e=>{
  e.preventDefault();const f=e.currentTarget,d=new FormData(f),b=f.querySelector('[type="submit"]'),error=$('#invite-error');b.disabled=true;error.hidden=true;
  try{if(d.get('password')!==d.get('confirm'))throw new Error('Passwords do not match.');await api('/api/invite',{method:'POST',body:{token:inviteToken,password:d.get('password')}});inviteToken=null;storageSet('sessionStorage','member-invite',null);await boot();}
  catch(err){error.textContent=err.message;error.hidden=false;}finally{b.disabled=false;}
 });
 enhancePasswords($('#auth'));hydrate();
}
async function boot() {
 try {
  state.session=await api('/api/session');authEpoch++;
  if(!state.session.authenticated){renderAuth(state.session.setupRequired);return;}
  setupToken=null;storageSet('sessionStorage','owner-setup',null);inviteToken=null;storageSet('sessionStorage','member-invite',null);
  document.body.dataset.role=isOwner()?'owner':'member';
  $('#auth').hidden=true;$('#auth').replaceChildren();$('#shell').hidden=false;document.querySelector('[data-skip]').hidden=false;
  route();await refresh(false);
 }catch(err){renderAuth(false);const alert=document.createElement('p');alert.className='field-error';alert.setAttribute('role','alert');alert.textContent='Couldn’t connect. Check your connection and reload to try again.';$('.auth-form-wrap').append(alert);$('#auth-form').hidden=true;const retry=document.createElement('button');retry.id='retry-connection';retry.className='button primary';retry.textContent='Try connecting again';$('.auth-form-wrap').append(retry);}
}
hydrate();setMenu(false);boot();
setInterval(()=>{if(state.session?.authenticated&&state.projects&&state.page==='overview'&&!document.hidden&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))void refresh(false);},30000);

function featurePage(){return heading(names[state.page],'',refreshButton())+'<div id="feature-pane"><div class="loading"><span class="spinner"></span>Loading…</div></div>';}
function operationTable(items){return items?.length?`<div class="card table-scroll"><table><thead><tr><th>Project / action</th><th>Result</th><th>Detail</th><th>Requested</th></tr></thead><tbody>${items.map(o=>`<tr><td><button class="project-name" data-project="${esc(o.uuid)}">${esc(resources().find(r=>r.uuid===o.uuid)?display(resources().find(r=>r.uuid===o.uuid)):o.uuid)}</button><p class="help">${esc(o.action)}</p></td><td><span class="badge ${['failed','unconfirmed'].includes(o.status)?'stopped':''}">${esc(o.status)}</span></td><td>${esc(o.detail)}</td><td>${esc(time(o.at))}</td></tr>`).join('')}</tbody></table></div>`:empty('No operations yet','Your next project action will be tracked here.','activity');}
function metricChart(samples,key,label){if(!samples?.length)return empty('Waiting for server samples','The host collector records CPU, memory and disk usage every two minutes.','server');const points=samples.map((s,i)=>`${i*480/Math.max(1,samples.length-1)},${95-Number(s[key])*0.85}`).join(' ');return `<svg class="metric-chart" viewBox="0 0 480 100" role="img" aria-label="${esc(label)} over time, latest ${Number(samples.at(-1)[key]).toFixed(1)} percent"><path class="chart-grid" d="M0 95H480M0 52H480M0 10H480"/><polyline class="chart-line" points="${points}" fill="none" stroke-width="2"/></svg>`;}
function monitoringPanel(data){const samples=data.metrics||[],last=samples.at(-1);return `<div class="panel-note">${icon('clock')}<span>Health is sampled from Coolify runtime status every minute; it does not measure external website uptime. Error trends count newly observed error/exception/fatal log lines, not all application requests.</span></div><div class="stats">${['cpu','memory','disk'].map(k=>stat(k.toUpperCase()+' usage',last?Number(last[k]).toFixed(1):null,last?`Percent · ${relative(last.at)}`:'Waiting for collector','server')).join('')}${stat('Active incidents',(data.incidents||[]).filter(i=>!i.resolved).length,'After three failed samples','warn')}</div><div class="cards-grid">${['cpu','memory','disk'].map(k=>`<section class="card card-pad"><h3>${k.toUpperCase()} · % · last 7 days</h3>${metricChart(samples,k,k)}</section>`).join('')}</div><section class="card card-pad detail-section"><div class="section-heading"><h2>Operator alerts</h2><button class="button" data-toggle-alerts="${data.alerts?'off':'on'}">${data.alerts?'Pause Telegram alerts':'Enable Telegram alerts'}</button></div><p class="help">New incidents notify the bot’s configured administrators once. Recovery closes the incident.</p>${(data.incidents||[]).length?(data.incidents||[]).map(i=>`<div class="health-row"><span>${esc(i.detail)}</span><strong>${i.resolved?'Recovered '+time(i.resolved):'Open since '+time(i.at)}</strong></div>`).join(''):empty('No incidents','Three consecutive failed samples open an incident.','check')}</section><section class="card card-pad detail-section"><h2>Resource health · last 24 hours</h2>${(data.health||[]).map(h=>`<div class="health-row"><span>${esc(resources().find(r=>r.uuid===h.uuid)?.name||h.uuid)}</span><strong>${(100*Number(h.healthy)/Math.max(1,Number(h.samples))).toFixed(1)}% running · ${number(h.samples)} samples · ${number((data.errors||[]).find(e=>e.uuid===h.uuid)?.count)} error lines</strong></div>`).join('')||empty('Collecting history','Health samples appear after the first monitoring round.','clock')}</section>`;}
function backupsPanel(data){return `<div class="panel-note">${icon('shield')}<span>Snapshots are encrypted with AES-256-GCM, restored into a temporary database and integrity-checked before being retained. Off-server copies are uploaded to the private GitHub repo. Download the recovery key in Settings and keep it separately.</span></div><section class="card card-pad"><h2>Backup schedule</h2><form id="backup-settings" class="form"><label>Interval in hours<input name="hours" type="number" min="1" max="168" value="${Number(data.hours||24)}" required></label><label>Local and off-server copies to keep<input name="keep" type="number" min="3" max="90" value="${Number(data.keep||30)}" required></label><div class="action-row"><button class="button" type="submit">Save schedule</button><button class="button primary" type="button" id="create-admin-backup">Back up now</button></div></form></section><section class="card table-scroll detail-section"><table><thead><tr><th>Created</th><th>Size</th><th>Off-server copy</th><th>Restore check</th></tr></thead><tbody>${(data.backups||[]).map(b=>`<tr><td>${esc(time(b.at))}</td><td>${number(b.bytes)} bytes</td><td>${b.uploaded?'Uploaded '+time(b.uploaded):'Waiting for uploader'}</td><td><button class="button small" data-verify-backup="${esc(b.name)}">Verify restore</button> <a class="button small" href="/api/backups/${encodeURIComponent(b.name)}/download">Download encrypted</a></td></tr>`).join('')||'<tr><td colspan="4">No snapshots yet. Create one to start.</td></tr>'}</tbody></table></section><p class="help detail-section">Restoring the live database stops the panel first. The operator command is <code>scripts/restore.py --name BACKUP_NAME</code>. It downloads the encrypted copy, validates it, preserves the current database, restores and restarts Coolify. Existing sessions are revoked.</p>`;}
function securityPanel(){return `<section class="card card-pad detail-section" id="security-panel"><h2>Two-factor sign-in & recovery</h2><p id="security-status" class="help">Loading security settings…</p><p id="security-wait" class="panel-note" role="status" hidden></p><form id="security-proof" class="form"><label>Current password<input name="password" type="password" autocomplete="current-password" maxlength="256"></label><label id="security-code-field" hidden><span id="security-code-label">Authenticator or unused recovery code</span><input id="security-code" name="code" autocomplete="one-time-code" maxlength="80"></label><div class="action-row"><button class="button primary" type="button" data-security-action="enroll">Set up authenticator</button><button class="button primary" type="button" data-security-action="confirm" hidden>Confirm enrollment</button><button class="button danger" type="button" data-security-action="disable" hidden>Disable two-factor</button><button class="button" type="button" data-security-action="codes">Generate new recovery codes</button><button class="button" type="button" data-security-action="key">Download backup recovery key</button></div></form><p class="field-error" id="security-error" role="alert" hidden></p><div id="security-secrets">${securitySecrets()}</div><p class="help">Start setup with your current password, then save the key in 1Password and confirm its six-digit code within ten minutes. Starting over replaces the key. When two-factor is enabled, account changes also require a fresh authenticator or recovery code.</p></section>`;}
function updateSecurityControls(){
 if(!$('#security-panel')||!state.session?.authenticated)return;
 if(state.enrollment?.expiresAt&&state.enrollment.expiresAt<=Date.now()){
  state.enrollment=null;$('#security-secrets').innerHTML=securitySecrets();
  $('#security-error').textContent='Enrollment expired. Set up your authenticator again to get a new key.';$('#security-error').hidden=false;
 }
 const enabled=!!state.security?.twoFactor,pending=!!state.enrollment;
 const remaining=Math.max(0,Math.ceil(((state.securityRetryUntil||0)-Date.now())/1000));
 $('#security-status').textContent=`Two-factor sign-in: ${enabled?'enabled':pending?'awaiting confirmation':'off'} · ${state.security?.recoveryCodes||0} recovery codes remaining`;
 const wait=$('#security-wait');wait.hidden=!remaining;
 if(remaining)wait.textContent=`Too many verification attempts. Try again in ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}. Verification is paused until then.`;
 document.querySelectorAll('[data-security-action]').forEach(button=>button.disabled=!!state.securityBusy||remaining>0);
 const enroll=$('[data-security-action="enroll"]');enroll.hidden=enabled;enroll.textContent=pending?'Start over':'Set up authenticator';enroll.classList.toggle('primary',!pending);
 $('[data-security-action="confirm"]').hidden=!pending||enabled;
 $('[data-security-action="disable"]').hidden=!enabled;
 $('#security-code-field').hidden=!enabled&&!pending;
 $('#security-code-label').textContent=pending?'Six-digit code from 1Password':'Authenticator or unused recovery code';
 $('#security-code').inputMode=pending?'numeric':'text';
}
async function runSecurityAction(action){
 if(state.securityBusy||(state.securityRetryUntil||0)>Date.now()||!$('#security-proof'))return;
 const epoch=authEpoch,d=new FormData($('#security-proof')),error=$('#security-error');
 const code=String(d.get('code')||'').replace(/\s/g,'');
 error.hidden=true;
 if(action!=='confirm'&&!d.get('password')){error.textContent='Enter your current password first.';error.hidden=false;return;}
 if(action==='confirm'&&!/^[0-9]{6}$/.test(code)){error.textContent='Enter the current six-digit code from 1Password.';error.hidden=false;return;}
 if(action!=='enroll'&&action!=='confirm'&&state.security?.twoFactor&&!code){error.textContent='Enter a fresh authenticator or unused recovery code.';error.hidden=false;return;}
 state.securityBusy=true;updateSecurityControls();
 try{
  const result=await api('/api/security/'+action,{method:'POST',body:{password:d.get('password'),code}});
  if(epoch!==authEpoch||!state.session?.authenticated)return;
  if(action==='enroll')state.enrollment={...result,expiresAt:Number(result.expiresAt)||Date.now()+600000};
  if(result.codes){state.securityCodes=result.codes;state.enrollment=null;}
  if(action==='disable')state.enrollment=null;
  if($('#security-secrets'))$('#security-secrets').innerHTML=securitySecrets();
  if(action==='key')downloadText('smashy-control-backup-key.json',JSON.stringify(result,null,2));
  const session=await api('/api/session');if(epoch!==authEpoch||!state.session?.authenticated)return;
  state.session=session;$('#security-proof')?.reset();await loadFeaturePage();
  if(action==='enroll')$('#security-code')?.focus();
  toast(action==='enroll'?'Save the key in 1Password, then confirm its current six-digit code.':'Security settings updated.');
 }catch(err){
  if(epoch===authEpoch&&state.session?.authenticated){
   if(err.retryAfter)state.securityRetryUntil=Date.now()+err.retryAfter*1000;
   error.textContent=err.message;error.hidden=false;
  }
 }finally{if(epoch===authEpoch){state.securityBusy=false;updateSecurityControls();}}
}
function securitySecrets(){return (state.enrollment?`<div class="panel-note"><div><strong>In your 1Password login, choose Edit → Add More → One-Time Password. Paste this key and save. Then enter its current six-digit code above and choose Confirm enrollment.</strong><pre class="secret-value">${esc(state.enrollment.secret)}</pre><p class="help">Issuer: Smashy Control · TOTP · 6 digits · 30 seconds</p></div></div>`:'')+(state.securityCodes?`<div class="panel-note"><div><strong>Save these one-use recovery codes now. Generating another set invalidates this set.</strong><pre class="secret-value">${state.securityCodes.map(esc).join('\n')}</pre><button class="button" id="download-recovery-codes">Download recovery codes</button></div></div>`:'');}
function downloadText(name,text){const blob=new Blob([text],{type:'text/plain'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function loadFeaturePage(){
 const page=state.page,epoch=authEpoch;
 try{
  if(['operations','monitoring','backups'].includes(page)){
   const data=await api('/api/'+page);if(state.page!==page||authEpoch!==epoch||!$('#feature-pane'))return;
   state.featureData=data;$('#feature-pane').innerHTML=page==='operations'?operationTable(data.operations):page==='monitoring'?monitoringPanel(data):backupsPanel(data);
  }
  if(page==='settings'){
   const data=await api('/api/security');if(state.page!==page||authEpoch!==epoch||!$('#security-status'))return;
   state.security=data;state.securityRetryUntil=Date.now()+Math.max(0,Number(data.retryAfter)||0)*1000;
   updateSecurityControls();
  }
 }catch(error){if(state.page===page&&authEpoch===epoch){const target=$('#feature-pane')||$('#security-error');if(target){target.textContent=error.message;target.hidden=false;}}}
}
function profilesPanel(profiles){return `<section class="card card-pad"><h2>Verified player profiles</h2><p class="help">Review the latest 100 verified player links. Unlinking notifies the account owner.</p>${profiles.map(p=>`<div class="health-row"><span>${esc(p.playerName||p.playerId)}<br><small>${esc(p.userLabel||p.chatId)}</small></span><button class="button small danger" ${state.botError?'disabled title="Refresh the bot before unlinking"':''} data-unlink-profile="${Number(p.chatId)}">Unlink</button></div>`).join('')||empty('No verified profiles','Approved profile claims will appear here.','users')}</section>`;}
function nextDetailTab(current,key){const tabs=Array.from(document.querySelectorAll('[data-detail-tab]')).map(e=>e.dataset.detailTab);const index=tabs.indexOf(current);return tabs[(index+(key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length];}
function installProjectExtras(){
 $('.detail-tabs').insertAdjacentHTML('beforeend','<button id="detail-tab-history" data-detail-tab="history" role="tab" aria-controls="detail-history" aria-selected="false" tabindex="-1">History</button>');
 $('#project-body').insertAdjacentHTML('beforeend','<section id="detail-history" data-detail-panel="history" role="tabpanel" aria-labelledby="detail-tab-history" hidden><div id="project-history">Loading history…</div></section>');
 $('#detail-overview').insertAdjacentHTML('beforeend','<section class="detail-section" id="project-module">Loading project module…</section>');
}
async function loadProjectExtras(uuid,generation){
 const sequence=++extrasSequence;
 const [module,history]=await Promise.allSettled([api(`/api/projects/${uuid}/module`),api(`/api/projects/${uuid}/deployments`)]);
 if(generation!==detailGeneration||state.selected!==uuid||sequence!==extrasSequence)return;
 if(module.status==='rejected'&&$('#project-module')&&!$('#module-type'))$('#project-module').textContent=module.reason.message;
 if(module.status==='fulfilled'&&$('#project-module')&&!$('#module-type')){
  const m=module.value;$('#project-module').innerHTML=`<h3>Project administration</h3><label class="filter-control"><span class="control-label">Admin module</span><select id="module-type">${(m.modules||[]).map(t=>`<option value="${esc(t.id)}" ${m.module?.id===t.id?'selected':''}>${esc(t.title)}</option>`).join('')}</select></label><p class="help">${m.uptime==null?'Collecting runtime health history':Number(m.uptime).toFixed(1)+'% running in '+number(m.samples)+' samples over 24 hours'} · ${number(m.errors)} new error lines observed</p><button class="button small" data-save-module="${esc(uuid)}">Save module</button>${m.module?.businessAdmin?'<a class="button small primary" href="#tennis" data-close="project-dialog">Open bot administration</a>':''}`;
 }
 const h=history.status==='fulfilled'?history.value:null;
 $('#project-history').innerHTML=(module.status==='fulfilled'?operationTable(module.value.operations):'')+`<h3 class="detail-section">Coolify deployments</h3>`+(h?.history?.length?`<div class="card table-scroll"><table><thead><tr><th>Commit</th><th>Status</th><th>Created</th></tr></thead><tbody>${h.history.map(d=>`<tr><td><code>${esc(d.commit?.slice(0,12))}</code></td><td>${esc(d.status)}</td><td>${esc(d.created)}</td></tr>`).join('')}</tbody></table></div>`:empty('No application deployment history',history.status==='rejected'?history.reason.message:'Compose services expose runtime status rather than application deployments.','activity'))+(h?.rollbacks?.length?`<h3 class="detail-section">Available rollback images</h3>${h.rollbacks.map(r=>`<div class="health-row"><code>${esc(r.commit)}</code><button class="button small danger" data-rollback-project="${esc(uuid)}" data-rollback-commit="${esc(r.commit)}">Roll back</button></div>`).join('')}`:'')+'<button class="button small detail-section" data-detail-tab="logs">View container logs</button>';
}
document.addEventListener('submit',async e=>{
 if(e.target.id==='backup-settings'){e.preventDefault();const b=e.target.querySelector('[type="submit"]');b.disabled=true;try{const d=new FormData(e.target);await api('/api/backups/settings',{method:'POST',body:{hours:Number(d.get('hours')),keep:Number(d.get('keep'))}});toast('Backup schedule saved.');}catch(error){toast(error.message,true);}finally{b.disabled=false;}}
 if(e.target.id==='recover-form'){e.preventDefault();const f=e.target,d=new FormData(f),button=f.querySelector('[type="submit"]'),error=$('#recover-error');button.disabled=true;try{if(d.get('password')!==d.get('confirm'))throw new Error('Passwords do not match.');await api('/api/recover',{method:'POST',body:{username:d.get('username'),code:d.get('code'),password:d.get('password')}});await boot();toast('Account recovered. Generate new recovery codes in Settings.');}catch(err){error.textContent=err.message;error.hidden=false;}finally{button.disabled=false;}}
});
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('button');if(!t||t.disabled)return;
 try{
  if(t.id==='recover-account'){
   $('.auth-form-wrap').innerHTML=`<h2>Recover your account</h2><p class="help">Use an unused recovery code to reset your password. This signs out all sessions, turns off two-factor sign-in, and invalidates the remaining codes.</p><form id="recover-form" class="form"><label>Username<input name="username" autocomplete="username" required maxlength="80"></label><label>Unused recovery code<input name="code" autocomplete="off" required maxlength="80"></label><label>New password<input name="password" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><label>Confirm new password<input name="confirm" type="password" autocomplete="new-password" minlength="14" maxlength="256" required></label><p class="field-error" id="recover-error" role="alert" hidden></p><button class="button primary" type="submit">Recover account</button><button class="button" type="button" id="back-to-login">Back to sign in</button></form>`;enhancePasswords($('#recover-form'));return;
  }
  if(t.id==='back-to-login'){renderAuth(false);return;}
  if(t.dataset.securityAction){
   const action=t.dataset.securityAction;
   if(action==='enroll'&&state.enrollment)confirmAction('Replace the authenticator key?','The current setup key will stop working. Save the new key in 1Password before confirming its code.','Generate new key',()=>runSecurityAction('enroll'));
   else await runSecurityAction(action);
   return;
  }
  if(t.id==='download-recovery-codes'){downloadText('smashy-control-recovery-codes.txt','Smashy Control - one-use recovery codes\n\n'+(state.securityCodes||[]).join('\n'));return;}
  if(t.dataset.feedbackReply){const id=Number(t.dataset.feedbackReply);$('#feature-dialog-title').textContent='Reply to feedback';$('#feature-dialog-body').innerHTML=`<p class="help">Your reply will be sent to the feedback author through Telegram.</p><label class="form">Reply<textarea id="feedback-reply-text" maxlength="3500" rows="6"></textarea></label><p id="reply-error" role="alert" class="field-error" hidden></p><button class="button primary" data-send-reply="${id}">Review reply</button>`;$('#feature-dialog').showModal();return;}
  if(t.dataset.sendReply){const text=$('#feedback-reply-text').value.trim(),id=Number(t.dataset.sendReply);if(!text){$('#reply-error').textContent='Write a reply first.';$('#reply-error').hidden=false;return;}confirmAction('Send this reply?',text,'Send reply',async()=>{await api(`/api/bot/feedback/${id}/reply`,{method:'POST',body:{text}});$('#feature-dialog').close();toast('Reply sent.');});return;}
  if(t.dataset.unlinkProfile){const id=Number(t.dataset.unlinkProfile);confirmAction('Unlink this verified profile?','The account owner will be notified through Telegram.','Unlink profile',async()=>{await api(`/api/bot/profiles/${id}/unlink`,{method:'POST'});toast('Profile unlinked.');void refresh();},true);return;}
  if(t.dataset.saveModule){t.disabled=true;await api(`/api/projects/${t.dataset.saveModule}/module`,{method:'POST',body:{type:$('#module-type').value}});toast('Project module saved.');t.disabled=false;return;}
  if(t.dataset.rollbackProject){const uuid=t.dataset.rollbackProject,commit=t.dataset.rollbackCommit;confirmAction('Roll back this application?',`Deploy the retained image for ${commit}. Current runtime configuration will still apply.`,'Roll back',async()=>{await api(`/api/projects/${uuid}/rollback`,{method:'POST',body:{commit}});toast('Rollback queued.');void loadProjectExtras(uuid,detailGeneration);},true);return;}
  if(t.dataset.toggleAlerts){await api('/api/monitoring/settings',{method:'POST',body:{alerts:t.dataset.toggleAlerts}});await loadFeaturePage();return;}
  if(t.id==='create-admin-backup'){t.disabled=true;await api('/api/backups',{method:'POST'});await loadFeaturePage();toast('Encrypted snapshot created and restore-verified. Off-server upload follows automatically.');return;}
  if(t.dataset.verifyBackup){t.disabled=true;await api(`/api/backups/${encodeURIComponent(t.dataset.verifyBackup)}/verify`,{method:'POST'});toast('Backup decrypted, restored in isolation and integrity-checked.');t.disabled=false;return;}
 }catch(error){if(state.session?.authenticated)toast(error.message,true);t.disabled=false;}
});
setInterval(updateSecurityControls,1000);
// The log fills itself from GitHub and the stores, so an open Apps page refreshes every minute.
setInterval(()=>{if(state.session?.authenticated&&state.page==='apps'&&!document.hidden&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||''))void refreshApps();},60000);
setInterval(()=>{if(!state.session?.authenticated||document.hidden)return;if(state.page==='operations'||state.page==='monitoring')void loadFeaturePage();if($('#project-dialog').open&&state.selected)void loadProjectExtras(state.selected,detailGeneration);},10000);

// Apps: a dashboard of every app and its full log — each change (which you can mark) and every
// App Store, TestFlight and Google Play release — separated by platform.
const PLATFORMS={ios:'iOS',mac:'Mac',android:'Android',windows:'Windows',linux:'Linux',web:'Web'};
const PLATFORM_ORDER=Object.keys(PLATFORMS);
const STORES={app_store:'App Store',testflight:'TestFlight',play:'Google Play'};
const TRACKS={production:'Production',beta:'Open testing',alpha:'Closed testing',internal:'Internal testing'};
const RELEASE_STATUS={READY_FOR_SALE:'Released',READY_FOR_DISTRIBUTION:'Released',PROCESSING_FOR_DISTRIBUTION:'Processing for release',PENDING_DEVELOPER_RELEASE:'Approved · waiting for you to release',PENDING_APPLE_RELEASE:'Approved · releasing',ACCEPTED:'Approved',IN_REVIEW:'In review',WAITING_FOR_REVIEW:'Waiting for review',READY_FOR_REVIEW:'Ready for review',PREPARE_FOR_SUBMISSION:'Preparing for submission',REJECTED:'Rejected',METADATA_REJECTED:'Metadata rejected',DEVELOPER_REJECTED:'Pulled from review',INVALID_BINARY:'Invalid binary',REPLACED_WITH_NEW_VERSION:'Replaced by a newer version',REMOVED_FROM_SALE:'Removed from sale',DEVELOPER_REMOVED_FROM_SALE:'Removed from sale',NOT_APPLICABLE:'Not applicable',PROCESSING:'Processing',VALID:'Ready to test',FAILED:'Processing failed',INVALID:'Invalid',EXPIRED:'Expired',completed:'Released',inProgress:'Rolling out',halted:'Halted',draft:'Draft'};
const LIVE=new Set(['READY_FOR_SALE','READY_FOR_DISTRIBUTION']);
function statusLabel(status){const [word,...rest]=String(status||'').split(' ');return [RELEASE_STATUS[word]||word.replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase()),...rest].join(' ');}
function statusTone(status,release){const word=String(status||'').split(' ')[0];if(LIVE.has(word)||(word==='completed'&&release?.track==='production'))return 'live';if(['VALID','completed','ACCEPTED','PENDING_DEVELOPER_RELEASE','PENDING_APPLE_RELEASE'].includes(word))return 'ready';if(['IN_REVIEW','WAITING_FOR_REVIEW','READY_FOR_REVIEW','PROCESSING','PROCESSING_FOR_DISTRIBUTION','inProgress'].includes(word))return 'pending';if(['REJECTED','METADATA_REJECTED','INVALID_BINARY','FAILED','INVALID','halted'].includes(word))return 'bad';return 'neutral';}
function localDay(ms){const d=new Date(Number(ms));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function changeDay(c){return c.day||localDay(c.at);}
function dayLabel(day){
 const date=new Date(`${day}T12:00:00`),now=new Date(),yesterday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1,12);
 const full=date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',...(date.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})});
 return day===localDay(now)?`Today · ${full}`:day===localDay(yesterday)?`Yesterday · ${full}`:full;
}
function clock(ms){return new Date(Number(ms)).toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});}
function platformsOf(c){return String(c.platforms||'').split(',').filter(Boolean);}
function platformChips(keys){return keys.map(k=>`<span class="platform-chip platform-${esc(k)}">${esc(PLATFORMS[k]||k)}</span>`).join('');}
const expandedChanges=new Set();
async function loadApps(){const [apps,changes,releases,purchases]=await Promise.all([api('/api/apps'),api('/api/changes?limit=1500'),api('/api/releases?limit=1500'),api('/api/purchases')]);return {apps:apps.apps,platforms:apps.platforms,imports:apps.imports,changes:changes.changes,releases:releases.releases,events:releases.events,purchases:purchases.purchases};}
function applyApps(value){state.apps=value.apps;state.appPlatforms=value.platforms;state.changes=value.changes||[];state.releases=value.releases||[];state.releaseEvents=value.events||[];state.purchases=value.purchases||[];state.imports=value.imports||{};}
async function refreshApps(){
 const epoch=authEpoch;
 try{const value=await loadApps();if(epoch!==authEpoch||!state.session?.authenticated)return;applyApps(value);state.appsError='';}
 catch(error){if(epoch!==authEpoch)return;state.appsError=error.message;}
 if(state.page==='apps')render();else updateAppsChrome();
}
function appBySlug(slug){return (state.apps||[]).find(a=>a.slug===slug);}
function appById(id){return (state.apps||[]).find(a=>Number(a.id)===Number(id));}
function appsHref(o={}){const f={appSlug:state.appSlug,logFilter:state.logFilter,platform:state.platform,...o},p=new URLSearchParams();if(f.appSlug)p.set('app',f.appSlug);if(f.platform!=='all')p.set('platform',f.platform);if(f.logFilter!=='all')p.set('show',f.logFilter);return '#apps'+(p.size?'?'+p:'');}
function appKeys(a){return a?.platformKeys||[];}
function appMark(a,size=''){if(a.icon)return `<span class="app-icon ${size}" aria-hidden="true"><img src="${esc(a.icon)}" alt=""></span>`;let h=0;for(const ch of a.name)h=(h*31+ch.charCodeAt(0))>>>0;return `<span class="project-icon app-icon-fallback ${size} ${['','purple','blue','amber'][h%4]}" aria-hidden="true">${esc(a.name.split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase())}</span>`;}
function plural(n,word){return `${number(n)} ${word}${Number(n)===1?'':'s'}`;}
function onPlatform(keys){return state.platform==='all'||keys.includes(state.platform);}
function releaseOf(e){return state.releases.find(r=>Number(r.id)===Number(e.releaseId))||e;}
/** The whole log for some apps as one list: changes and release events, filtered by platform and view. */
function timeline(apps){
 const ids=new Set(apps.map(a=>Number(a.id))),view=state.logFilter,items=[];
 if(view==='all')for(const c of state.changes)if(ids.has(Number(c.appId))&&onPlatform(platformsOf(c))&&view==='all')items.push({kind:'change',day:changeDay(c),at:Number(c.at),item:c});
 if(view==='all'||view==='releases')for(const e of state.releaseEvents)if(!(Number(e.baseline)&&!Number(e.dated))&&ids.has(Number(e.appId))&&onPlatform([e.platform]))items.push({kind:'release',day:localDay(e.at),at:Number(e.at),item:e});
 if((view==='all'||view==='purchases')&&state.platform==='all')for(const p of state.purchases)if(ids.has(Number(p.appId))&&(Number(p.revenue)||Number(p.transactions)||Number(p.trials)||Number(p.refunds)||Number(p.expired)||Number(p.cancellations)))items.push({kind:'purchases',day:p.day,at:Date.parse(`${p.day}T23:59:59Z`),item:p});
 return items;
}
const TYPES={feature:['Feature','sparkles'],fix:['Fix','bug'],perf:['Performance','gauge'],ui:['Design','palette'],l10n:['Localization','languages'],aso:['ASO','search'],monetization:['Monetization','dollar'],release:['Version','tag'],refactor:['Refactor','code'],tests:['Tests','testtube'],docs:['Docs','book'],tooling:['Tooling','wrench'],marketing:['Marketing','megaphone'],revert:['Revert','undo']};
const STORE_ICONS={app_store:'apple',testflight:'plane',play:'play'};
function chip(kind,label,ic,title=label){return `<span class="type-chip type-${esc(kind)}" title="${esc(title)}">${icon(ic)}<span>${esc(label)}</span></span>`;}
function typeChip(type){const [label,ic]=TYPES[type]||TYPES.feature;return chip(type,label,ic);}
function isProduction(r){const word=String(r.status||'').split(' ')[0];return (r.store==='app_store'&&LIVE.has(word))||(r.store==='play'&&r.track==='production'&&word==='completed');}
function liveVersions(a){
 return appKeys(a).map(k=>{const r=state.releases.filter(x=>Number(x.appId)===Number(a.id)&&x.platform===k);const live=k==='android'?r.find(x=>x.store==='play'&&x.track==='production'):r.find(x=>x.store==='app_store'&&LIVE.has(x.status));return `<span class="live-version ${live?'':'none'}"><span>${esc(PLATFORMS[k]||k)}</span> ${live?esc(live.version):'—'}</span>`;}).join('');
}
function platformToggle(keys){
 if(keys.length<2)return '';
 return `<div class="toggle platform-toggle" role="group" aria-label="Platform">${[['all','All'],...keys.map(k=>[k,PLATFORMS[k]||k])].map(([k,l])=>`<button data-platform="${esc(k)}" class="${state.platform===k?'active':''}" aria-pressed="${state.platform===k}">${esc(l)}</button>`).join('')}</div>`;
}
function appsPage(){
 if(!state.apps)return heading('Apps','',refreshButton())+(state.appsError?`<div class="panel-note error">${icon('warn')}<span>${esc(state.appsError)}</span><button class="button small" data-refresh>Retry</button></div>`:'<div class="loading"><span class="spinner"></span></div>');
 const stale=importWarning()+(state.appsError?`<div class="panel-note error" role="status">${icon('warn')}<span>Couldn’t refresh. ${esc(state.appsError)}</span><button class="button small" data-refresh>Retry</button></div>`:'');
 if(!state.appSlug)return stale+appsDashboard();
 const app=appBySlug(state.appSlug);
 return app?stale+appDetail(app):heading('App not found','',`<a class="button" href="#apps">All apps</a>`)+stale;
}
/** The log is only as current as the host imports; say so when one stops arriving. */
function importWarning(){
 const limits={commits:[30,'commits'],releases:[45,'store releases'],purchases:[180,'purchases']},late=Object.entries(limits).filter(([k,[minutes]])=>Number(state.imports?.[k])&&Date.now()-Number(state.imports[k])>minutes*60000);
 if(!late.length)return '';
 const oldest=Math.min(...late.map(([k])=>Number(state.imports[k])));
 return `<div class="panel-note error" role="status">${icon('warn')}<span>No new ${late.map(([,[,label]])=>label).join(', ')} since ${esc(relative(oldest).toLowerCase())}. The host import may have stopped.</span></div>`;
}
function appsDashboard(){
 const keys=PLATFORM_ORDER.filter(k=>state.apps.some(a=>appKeys(a).includes(k)));
 if(state.platform!=='all'&&!keys.includes(state.platform))state.platform='all';
 const apps=state.apps.filter(a=>onPlatform(appKeys(a)));
 return heading('Apps','',`${refreshButton()}${isOwner()?`<button class="button" data-app-form>${icon('plus')} Add app</button>`:''}`)+
  (apps.length?`<div class="app-grid">${apps.map(appCard).join('')}</div>`:`<div class="card">${empty('No apps','Add an app to start its log.','smartphone')}</div>`)+
  changeLog(timeline(apps),true,keys);
}
function appCard(a){
 return `<a class="card app-card" href="${esc(appsHref({appSlug:a.slug,logFilter:'all'}))}"><div class="app-card-top">${appMark(a)}<strong>${esc(a.name)}</strong></div><div class="live-versions">${liveVersions(a)}</div></a>`;
}
function platformCard(a,k){
 const rel=state.releases.filter(r=>Number(r.appId)===Number(a.id)&&r.platform===k).sort((x,y)=>Number(y.created)-Number(x.created));
 const row=(label,r)=>`<div class="platform-row"><span>${esc(label)}</span>${r?`<span><b>${esc(r.version||'—')}</b>${r.build?` <span class="muted">(${esc(r.build)})</span>`:''}${isProduction(r)?'':` <span class="release-status tone-${statusTone(r.status,r)}">${esc(statusLabel(r.status))}</span>`}</span>`:'<span class="muted">—</span>'}</div>`;
 let rows='';
 if(k==='android'){
  const tracks=[...new Set(rel.filter(r=>r.store==='play').map(r=>r.track))];
  rows=['production','beta','alpha','internal',...tracks].filter((t,i,all)=>tracks.includes(t)&&all.indexOf(t)===i).map(t=>row(TRACKS[t]||t,rel.find(r=>r.store==='play'&&r.track===t))).join('');
 }else{
  const versions=rel.filter(r=>r.store==='app_store'),live=versions.find(r=>LIVE.has(r.status)),next=versions.find(r=>!LIVE.has(r.status)&&!['REPLACED_WITH_NEW_VERSION','REMOVED_FROM_SALE','DEVELOPER_REMOVED_FROM_SALE'].includes(r.status)&&(!live||Number(r.created)>Number(live.created)));
  const build=rel.find(r=>r.store==='testflight');
  rows=versions.length||build?row('Live',live)+(next?row('Next',next):'')+row('TestFlight',build):'';
 }
 return `<button class="card platform-card ${state.platform===k?'selected':''}" data-platform="${esc(k)}" aria-pressed="${state.platform===k}"><div class="platform-card-head"><span class="platform-chip platform-${esc(k)}">${esc(PLATFORMS[k]||k)}</span></div>${rows||`<p class="help">${k==='android'?(a.playPackage?'Waiting for Google Play.':'Add the Play package in Edit app.'):(a.ascId?'Waiting for App Store Connect.':'Add the App Store ID in Edit app.')}</p>`}</button>`;
}
function appDetail(a){
 const keys=appKeys(a);if(state.platform!=='all'&&!keys.includes(state.platform))state.platform='all';
 const links=[[a.website,'globe','Website',''],[a.appStore,'apple','App Store',''],[a.playStore,'play','Google Play',''],...a.repos.map(r=>[`https://github.com/${r}`,'repo',r,r.split('/')[1]])].filter(([u])=>u).map(([u,ic,title,text])=>`<a class="button small${text?'':' icon-only'}" href="${esc(u)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}" aria-label="${esc(title)}">${icon(ic)}${text?esc(text):''}</a>`).join('');
 return heading(`<span class="app-title">${appMark(a,'large')}<span>${esc(a.name)}</span></span>`,'',`${links}${isOwner()?`<button class="button small icon-only" data-app-form="${Number(a.id)}" title="Edit app" aria-label="Edit app">${icon('edit')}</button>`:''}`)+
  `<div class="platform-grid">${keys.map(k=>platformCard(a,k)).join('')}</div>`+
  changeLog(timeline([a]),false,keys);
}
/** One row per release state: the same version on several platforms, Play tracks or TestFlight builds is shown once. */
function mergeReleases(list){
 const out=[],groups=new Map();
 for(const x of list){
  if(x.kind!=='release'){out.push(x);continue;}
  const e=x.item,prod=isProduction(e),key=[e.appId,e.store,e.version,e.status,prod].join('|');
  let g=groups.get(key);
  if(!g){g={kind:'release',at:x.at,prod,item:{...e,platforms:[],tracks:[],builds:[]}};groups.set(key,g);out.push(g);}
  const it=g.item;
  if(!it.platforms.includes(e.platform))it.platforms.push(e.platform);
  if(e.store==='play'&&e.track&&!it.tracks.includes(e.track))it.tracks.push(e.track);
  if(e.build&&!it.builds.includes(e.build))it.builds.push(e.build);
  if(!it.url&&e.url)it.url=e.url;g.at=Math.max(g.at,x.at);
 }
 for(const g of groups.values()){g.item.platforms.sort((a,b)=>PLATFORM_ORDER.indexOf(a)-PLATFORM_ORDER.indexOf(b));g.item.builds.sort((a,b)=>Number(a)-Number(b));}
 return out;
}
const openGroups=new Set();
/** Rows for one day (and app): product changes first, then store updates, then minor changes (docs, tooling, ASO, ...), collapsed per type when there are several. */
function logRows(list,scope){
 if(!list.length)return '';
 const quiet=new Map();
 for(const x of list)if(x.kind==='change'&&x.item.minor){const t=x.item.type||'feature';if(!quiet.has(t))quiet.set(t,[]);quiet.get(t).push(x.item);}
 const grouped=new Set([...quiet.entries()].filter(([,v])=>v.length>1).map(([t])=>t)),rows=[],stores=[],quietRows=[],money=[];
 for(const x of list){
  if(x.kind==='purchases'){money.push(purchasesRow(x.item));continue;}
  if(x.kind==='release'){stores.push(releaseRow(x.item,false));continue;}
  const c=x.item,t=c.type||'feature';
  if(!c.minor){rows.push(changeRow(c,false));continue;}
  if(!grouped.has(t)){quietRows.push(changeRow(c,false));continue;}
  if(quiet.get(t)[0]!==c)continue;
  const items=quiet.get(t),key=`${scope}|${t}`,open=openGroups.has(key),[label]=TYPES[t]||TYPES.feature;
  quietRows.push(`<div class="change-group"><button class="change-group-head" data-group="${esc(key)}" aria-expanded="${open}">${typeChip(t)}<strong>${plural(items.length,'change')}</strong><span class="change-group-preview">${items.map(i=>esc(i.title)).join(' · ')}</span>${icon('chevron')}</button><div class="change-group-body" ${open?'':'hidden'} aria-label="${esc(label)} changes">${items.map(i=>changeRow(i,false)).join('')}</div></div>`);
 }
 return `<div class="card change-list">${[...money,...rows,...stores,...quietRows].join('')}</div>`;
}
function changeLog(items,showApp,keys=[]){
 const view=state.logFilter,days=new Map();
 for(const x of items){if(!days.has(x.day))days.set(x.day,[]);days.get(x.day).push(x);}
 const views=`<div class="toggle" role="group" aria-label="Show">${[['all','All'],['releases','Releases'],['purchases','Purchases']].map(([k,l])=>`<button data-log-filter="${k}" class="${view===k?'active':''}" aria-pressed="${view===k}">${l}</button>`).join('')}</div>`;
 const groups=[...days.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([day,list])=>{
  const merged=mergeReleases(list.sort((a,b)=>b.at-a.at)),hero=merged.filter(x=>x.kind==='release'&&x.prod),rest=merged.filter(x=>!(x.kind==='release'&&x.prod));
  // On the dashboard each day is split by app, so rows don't repeat the app.
  const apps=[...new Set(rest.map(x=>Number(x.item.appId)))];
  const body=showApp?apps.map(id=>{const a=appById(id),own=rest.filter(x=>Number(x.item.appId)===id);return `<div class="app-group"><div class="app-group-head">${appTag(a)}</div>${logRows(own,`${day}|${id}`)}</div>`;}).join(''):logRows(rest,day);
  return `<section class="day-group" aria-labelledby="day-${day}"><div class="day-head"><h3 id="day-${day}">${esc(dayLabel(day))}</h3></div>${hero.map(x=>releaseHero(x.item,showApp)).join('')}${body}</section>`;
 }).join('');
 const none=view==='releases'?empty('No releases yet','','download'):view==='purchases'?empty(state.platform==='all'?'No purchases yet':'Purchases cover all platforms','','dollar'):empty('Nothing yet','Link a repository or store IDs in Edit app.','calendar');
 return `<section class="change-log"><div class="log-toolbar">${platformToggle(keys)}${views}</div>${groups||`<div class="card">${none}</div>`}</section>`;
}
function appTag(a){return a?`<a class="app-tag" href="${esc(appsHref({appSlug:a.slug,logFilter:'all'}))}" title="${esc(a.name)}">${appMark(a,'tiny')}<span>${esc(a.name)}</span></a>`:'';}
function changeRow(c,showApp){
 const a=appById(c.appId),id=Number(c.id),details=String(c.details||''),long=!!details,open=expandedChanges.has(id);
 const repo=a&&a.repos.length>1?`${String(c.repo).split('/')[1]} `:'';
 const source=c.source==='git'?`<a class="text-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer" title="Open commit">${icon('commit')}${esc(repo)}${esc(String(c.sha||'').slice(0,7))}</a>`:'';
 return `<article class="change-row ${c.marked?'marked':''}"><button class="mark-toggle" data-mark="${id}" aria-pressed="${!!c.marked}" aria-label="${c.marked?'Unmark':'Mark'} ${esc(c.title)}" title="${c.marked?'Marked':'Mark'}">${icon(c.marked?'circlecheck':'circle')}</button><div class="change-main"><div class="change-title">${typeChip(c.type)}<strong>${esc(c.title)}</strong>${long?`<button class="icon-button expand ${open?'open':''}" data-expand="${id}" aria-expanded="${open}" aria-controls="details-${id}" aria-label="${open?'Hide':'Show'} details">${icon('chevron')}</button>`:''}</div>${details?`<p class="change-details" id="details-${id}" ${open?'':'hidden'}>${esc(details)}</p>`:''}<p class="change-meta">${showApp?appTag(a):''}${platformChips(platformsOf(c))}${c.author?`<span class="author" title="Author">${icon('user')}${esc(c.author)}</span>`:''}${c.coauthors?`<span class="author" title="Co-author">${icon('bot')}${esc(c.coauthors)}</span>`:''}${source}<span>${esc(clock(c.at))}</span></p></div></article>`;
}
function purchasesRow(p){
 const money=new Intl.NumberFormat(undefined,{style:'currency',currency:p.currency||'USD',maximumFractionDigits:2}).format(Number(p.revenue)||0);
 const part=(ic,n,word,title)=>Number(n)?`<span class="purchase-part" title="${esc(title)}">${icon(ic)}${word==='expired'?`${number(n)} expired`:plural(n,word)}</span>`:'';
 return `<article class="change-row purchases-row"><div class="change-main"><div class="change-title">${chip('purchases','Purchases','dollar')}<strong>${esc(money)}</strong>${part('receipt',p.transactions,'purchase','Paid transactions')}${part('userplus',p.subscriptions,'new subscription','New paid subscriptions')}${part('hourglass',p.trials,'trial','Trials started')}${part('cancel',p.cancellations,'cancellation','Subscriptions set to cancel that day (estimated from RevenueCat subscription status)')}${part('userminus',p.expired,'expired','Subscriptions that ended')}${part('undo',p.refunds,'refund','Refunded transactions')}${Number(p.incomplete)?'<span class="muted">so far</span>':''}</div></div></article>`;
}
function releaseWhat(e){return `${esc(e.version||'')}${e.builds.length?` <span class="muted">(${e.builds.map(esc).join(', ')})</span>`:''}`;}
function releaseLink(e){return e.url?`<a class="text-link" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer" title="Open in ${e.store==='play'?'Google Play':'App Store Connect'}" aria-label="Open in ${e.store==='play'?'Google Play':'App Store Connect'}">${icon('external')}</a>`:'';}
function releaseRow(e,showApp){
 const tone=statusTone(e.status,e),tracks=e.store==='play'?e.tracks.map(t=>TRACKS[t]||t).join(' · '):'';
 return `<article class="change-row release-row tone-${tone}"><div class="change-main"><div class="change-title">${chip('release',STORES[e.store]||e.store,STORE_ICONS[e.store]||'tag')}<strong>${releaseWhat(e)}</strong>${tracks?`<span class="muted">${esc(tracks)}</span>`:''}<span class="release-status tone-${tone}">${esc(statusLabel(e.status))}</span>${platformChips(e.platforms)}<span class="change-meta inline">${showApp?appTag(appById(e.appId)):''}${Number(e.dated)?`<span>${esc(clock(e.at))}</span>`:''}${releaseLink(e)}</span></div></div></article>`;
}
function releaseHero(e,showApp){
 const a=appById(e.appId);
 return `<article class="release-hero"><span class="release-hero-icon">${icon('rocket')}</span><div class="release-hero-body"><div class="release-hero-title">${showApp&&a?`${appMark(a,'tiny')}<span>${esc(a.name)}</span> `:''}<span>${releaseWhat(e)} released</span></div><div class="change-meta">${platformChips(e.platforms)}<span>${icon(STORE_ICONS[e.store]||'tag')}${esc(STORES[e.store]||e.store)}</span>${Number(e.dated)?`<span>${esc(clock(e.at))}</span>`:''}${releaseLink(e)}</div></div></article>`;
}
/** Sidebar sections keep the app log apart from Coolify infrastructure. */
/** Sidebar sections keep the app log apart from Coolify infrastructure. */
function sectionOf(page){
 if(page==='apps')return {name:'Apps'};
 if(['overview','projects','operations','monitoring','backups'].includes(page))return {name:'Infrastructure'};
 if(page==='tennis')return {name:'Bots'};
 return {name:'Account'};
}
function updateAppsChrome(){
 const root=$('#crumb-root');if(root)root.textContent=sectionOf(state.page).name;
 const app=state.page==='apps'&&state.appSlug?appBySlug(state.appSlug):null;
 if(app){$('#crumb').textContent=app.name;document.title=`${app.name} — Smashy Control`;}
 const all=document.querySelector('[data-page="apps"]');if(all&&app){all.classList.remove('active');all.dataset.active='false';all.removeAttribute('aria-current');}
 const list=$('#apps-nav');
 if(list){
  const html=(state.apps||[]).map(a=>{const active=app&&app.id===a.id;return `<a class="sidebar-menu-button app-nav-link ${active?'active':''}" href="${esc(appsHref({appSlug:a.slug,logFilter:'all',platform:'all'}))}" ${active?'aria-current="page"':''}>${appMark(a,'tiny')}<span class="sidebar-menu-label">${esc(a.name)}</span></a>`;}).join('');
  if(list.innerHTML!==html)list.innerHTML=html;
 }
}
function openFormDialog(title,html,focus){
 $('#feature-dialog').classList.add('wide');$('#feature-dialog-title').textContent=title;$('#feature-dialog-body').innerHTML=html;
 if(!$('#feature-dialog').open)$('#feature-dialog').showModal();$('#feature-dialog-body').querySelector(focus)?.focus();
}
$('#feature-dialog').addEventListener('close',()=>$('#feature-dialog').classList.remove('wide'));
function openAppForm(id){
 const a=id?appById(id):null,devices=state.appPlatforms||['iPhone','iPad','Watch','Mac','Android','Windows','Linux','Web'];
 openFormDialog(a?`Edit ${a.name}`:'Add app',`<form id="app-form" class="form" data-id="${a?Number(a.id):''}"><label>Name<input name="name" required maxlength="60" autocomplete="off" value="${esc(a?.name||'')}"></label><fieldset class="platform-picker"><legend>Devices</legend>${devices.map(p=>`<label class="check-row"><input type="checkbox" name="platforms" value="${esc(p)}" ${a?.platforms.includes(p)?'checked':''}> ${esc(p)}</label>`).join('')}</fieldset><label>GitHub repositories <span class="muted">(one owner/name per line; commits are imported automatically)</span><textarea name="repos" rows="3" spellcheck="false" placeholder="owner/repository">${esc((a?.repos||[]).join('\n'))}</textarea></label><div class="form-pair"><label>App Store app ID <span class="muted">(the number in the App Store link)</span><input name="ascId" inputmode="numeric" maxlength="15" value="${esc(a?.ascId||'')}" placeholder="6770987720"></label><label>Google Play package<input name="playPackage" maxlength="150" spellcheck="false" value="${esc(a?.playPackage||'')}" placeholder="com.example.app"></label></div><label>Website<input name="website" type="url" placeholder="https://" value="${esc(a?.website||'')}"></label><label>App Store link<input name="appStore" type="url" placeholder="https://apps.apple.com/…" value="${esc(a?.appStore||'')}"></label><label>Google Play link<input name="playStore" type="url" placeholder="https://play.google.com/…" value="${esc(a?.playStore||'')}"></label><p class="field-error" id="app-error" role="alert" hidden></p><div class="confirm-actions">${a?`<button class="button danger push-left" type="button" data-delete-app="${Number(a.id)}">${icon('trash')} Delete app</button>`:''}<button class="button" type="button" data-close="feature-dialog">Cancel</button><button class="button primary" type="submit">${a?'Save app':'Add app'}</button></div></form>`,'[name="name"]');
}
async function submitForm(form,errorId,label,send){
 const button=form.querySelector('[type="submit"]'),error=$('#'+errorId);button.disabled=true;button.textContent='Saving…';error.hidden=true;
 try{await send(new FormData(form));$('#feature-dialog').close();await refreshApps();}
 catch(err){if(state.session?.authenticated){error.textContent=err.message;error.hidden=false;}}
 finally{button.disabled=false;button.textContent=label;}
}
document.addEventListener('submit',async e=>{
 const f=e.target;
 if(f.id==='app-form'){e.preventDefault();const id=f.dataset.id;await submitForm(f,'app-error',id?'Save app':'Add app',async d=>{
  const body={name:d.get('name').trim(),platforms:d.getAll('platforms'),repos:String(d.get('repos')).split(/[\s,]+/).map(r=>r.trim().replace(/^https:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/$/,'')).filter(Boolean),ascId:d.get('ascId').trim(),playPackage:d.get('playPackage').trim(),website:d.get('website').trim(),appStore:d.get('appStore').trim(),playStore:d.get('playStore').trim()};
  if(!body.platforms.length)throw new Error('Choose at least one device.');
  const saved=await api(id?`/api/apps/${Number(id)}`:'/api/apps',{method:'POST',body});
  if(!id)location.hash=appsHref({appSlug:saved.slug,logFilter:'all',platform:'all'});toast(id?'App saved.':`${saved.name} added. Its commits and releases appear after the next import.`);
 });}
});
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('[data-mark]');if(!t||t.disabled||!state.session?.authenticated)return;
 const id=Number(t.dataset.mark),c=state.changes.find(x=>Number(x.id)===id),marked=t.getAttribute('aria-pressed')!=='true';t.disabled=true;
 try{await api(`/api/changes/${id}`,{method:'POST',body:{marked}});if(c)c.marked=marked;await refreshApps();}
 catch(error){if(state.session?.authenticated)toast(error.message,true);}
 finally{const current=document.querySelector(`[data-mark="${id}"]`);if(current)current.disabled=false;}
});
document.addEventListener('click',async e=>{
 const t=e.target.closest?.('button');if(!t||t.disabled||!state.session?.authenticated)return;
 try{
  if(t.dataset.platform){state.platform=state.platform===t.dataset.platform&&t.classList.contains('platform-card')?'all':t.dataset.platform;history.replaceState(null,'',appsHref());render();document.querySelector(`.platform-toggle [data-platform="${state.platform}"]`)?.focus();return;}
  if(t.dataset.logFilter){state.logFilter=t.dataset.logFilter;history.replaceState(null,'',appsHref());render();document.querySelector(`[data-log-filter="${state.logFilter}"]`)?.focus();return;}
  if(t.dataset.group){const key=t.dataset.group,open=!openGroups.has(key);if(open)openGroups.add(key);else openGroups.delete(key);t.setAttribute('aria-expanded',String(open));t.nextElementSibling.hidden=!open;return;}
  if(t.dataset.expand){const id=Number(t.dataset.expand),open=!expandedChanges.has(id);if(open)expandedChanges.add(id);else expandedChanges.delete(id);const d=$(`#details-${id}`);if(d)d.hidden=!open;t.setAttribute('aria-expanded',String(open));t.classList.toggle('open',open);t.setAttribute('aria-label',`${open?'Hide':'Show'} details`);return;}
  if(t.dataset.appForm!==undefined){openAppForm(t.dataset.appForm);return;}
  if(t.dataset.deleteApp){const a=appById(t.dataset.deleteApp);confirmAction(`Delete ${a?.name||'this app'}?`,'Its whole log, including release history, is deleted with it. This can’t be undone.','Delete app',async()=>{await api(`/api/apps/${Number(t.dataset.deleteApp)}/delete`,{method:'POST'});$('#feature-dialog').close();location.hash='apps';await refreshApps();toast('App deleted.');},true);return;}
 }catch(error){toast(error.message,true);t.disabled=false;}
});
// Theme: follow the system until the owner picks light or dark; the choice is applied before paint by theme.js.
const THEMES=['system','light','dark'],THEME_NAMES={system:'match system',light:'light',dark:'dark'};
function currentTheme(){const t=storageGet('localStorage','theme');return t==='light'||t==='dark'?t:'system';}
function applyTheme(theme){
 if(theme==='system')document.documentElement.removeAttribute('data-theme');else document.documentElement.setAttribute('data-theme',theme);
 storageSet('localStorage','theme',theme==='system'?null:theme);
 const next=THEMES[(THEMES.indexOf(theme)+1)%THEMES.length],button=$('#theme-toggle');
 if(button){button.innerHTML=icon(theme==='system'?'monitor':theme==='light'?'sun':'moon');button.setAttribute('aria-label',`Theme: ${THEME_NAMES[theme]}. Switch to ${THEME_NAMES[next]}`);button.title=`Theme: ${THEME_NAMES[theme]}`;}
}
$('#theme-toggle')?.addEventListener('click',()=>{const next=THEMES[(THEMES.indexOf(currentTheme())+1)%THEMES.length];applyTheme(next);toast(`Theme: ${THEME_NAMES[next]}.`);});
applyTheme(currentTheme());
