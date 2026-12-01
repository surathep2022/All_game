      const firebaseConfig = {
          apiKey: "AIzaSyADzVirlflWjw7ux1i8fRNFUNSBT139-6I",
          authDomain: "slot-machine-ff297.firebaseapp.com",
          databaseURL: "https://slot-machine-ff297-default-rtdb.asia-southeast1.firebasedatabase.app",
          projectId: "slot-machine-ff297",
          storageBucket: "slot-machine-ff297.firebasestorage.app",
          messagingSenderId: "196859530049",
          appId: "1:196859530049:web:09ba13fa577fd5fbe1efc0"
      };

      if (firebase && firebase.apps && firebase.apps.length === 0) {
          firebase.initializeApp(firebaseConfig);
      }

      const db = firebase.database();
      let dbQueue = [];
      let dbStock = {};
      let dbTotalSpins = 0;
      let resolveFirebaseStateReady;
      let firebaseStateLoadError = null;
      let prizeOrdersLoadError = null;
      const firebaseStateReady = new Promise((resolve) => {
          resolveFirebaseStateReady = resolve;
      });
      let prizes = [];
      let prizeLoadError = null;
      let prizeOrders = {};
      let sponsors = [];
      let stockList = [];

      function normalizeQueue(queueData) {
          if (Array.isArray(queueData)) {
              return queueData
                  .map((item) => typeof item === 'object' && item !== null && item.name ? item.name : String(item || ''))
                  .filter(Boolean);
          }

          if (queueData && typeof queueData === 'object') {
              return Object.keys(queueData)
                  .map((key) => {
                      const item = queueData[key];
                      return typeof item === 'object' && item !== null && item.name ? item.name : String(item || '');
                  })
                  .filter(Boolean);
          }

          return [];
      }

      function getCurrentPlayerName() {
          const uniqueQueue = [...new Set(dbQueue)];
          return uniqueQueue[0] || 'ลงทะเบียนลุ้นรับของรางวัล'; // Return the first unique name or a default message
      }

      function removeCurrentPlayerFromQueue() {
          if (!dbQueue.length) return;

          const nextQueue = [...new Set(dbQueue.slice(1))];
          const queueObject = {};
          nextQueue.forEach((name, index) => {
              queueObject[index] = {
                  name,
                  status: 'waiting',
                  timestamp: Date.now(),
              };
          });

          db.ref('customerQueue').set(queueObject).catch((error) => {
              console.error('ไม่สามารถอัปเดตคิวผู้เล่นได้:', error);
          });
      }

      function updateCurrentPlayerBadge() {
          const badge = document.getElementById('player-name-display');
          if (!badge) return;

          // ดึงชื่อผู้เล่น แล้วนำมาผ่านฟังก์ชัน formatDisplayName ก่อนแสดงผล
          const rawName = getCurrentPlayerName();
          badge.textContent = formatDisplayName(rawName);
      }

      function formatDisplayName(fullName) {
          // 1. เช็กค่าว่าง หรือไม่ใช่ string
          if (!fullName || typeof fullName !== 'string') return "ไม่ระบุชื่อ";

          // 2. ตัดช่องว่างหน้า-หลัง และใช้ regex Split ด้วย \s+ เพื่อป้องกันช่องว่างติดกันหลายตัว
          const cleanName = fullName.trim();
          if (!cleanName) return "ไม่ระบุชื่อ";

          let firstName = cleanName.split(/\s+/)[0];

          // 3. ถ้ายาวเกิน 10 ตัวอักษร ให้ตัดเหลือ 10 แล้วต่อด้วย xxxxxx
          if (firstName.length > 10) {
              firstName = firstName.substring(0, 10) + "xxxxxx";
          }

          return firstName;
      }

      db.ref().on(
          'value',
          (snapshot) => {
              const data = snapshot.val() || {};
              dbQueue = normalizeQueue(data.customerQueue || {});
              dbTotalSpins = Number(data.totalSpins) || 0;
              firebaseStateLoadError = null;
              updateCurrentPlayerBadge();
              resolveFirebaseStateReady();
          },
          (error) => {
              firebaseStateLoadError = error;
              console.error('ไม่สามารถโหลดสถานะเกมจาก Firebase ได้:', error);
              resolveFirebaseStateReady();
          },
      );

      // ฟังก์ชันสำหรับดึงข้อมูลรางวัลจากฐานข้อมูล
      async function loadPrizesFromDatabase() {
          try {
              const response = await fetch('/api/prizes');
              if (!response.ok) {
                  throw new Error(`โหลดรายการรางวัลไม่สำเร็จ (${response.status})`);
              }
              const result = await response.json();

              if (!result.success || !Array.isArray(result.data)) {
                  throw new Error(result.message || 'รูปแบบรายการรางวัลไม่ถูกต้อง');
              }

              prizes = result.data
                  .filter(item => item.status === 'on')
                  .map(item => ({
                      ...item,
                      name: item.product_name,
                      image: item.image_path,
                  }));

              if (!prizes.length) {
                  throw new Error('ไม่พบรายการรางวัลที่เปิดใช้งาน');
              }

              prizeLoadError = null;
          } catch (error) {
              prizeLoadError = error;
              console.error('เกิดข้อผิดพลาดในการเชื่อมต่อ API:', error);
          }
      }

      const prizesReady = loadPrizesFromDatabase();

      async function loadprize_orders() {
          try {
              const response = await fetch('/api/prize-orders');
              if (!response.ok) {
                  throw new Error(`โหลดลำดับรางวัลไม่สำเร็จ (${response.status})`);
              }

              const result = await response.json();

              if (!result.success || !result.data || typeof result.data !== 'object') {
                  throw new Error(result.message || 'รูปแบบข้อมูลลำดับรางวัลไม่ถูกต้อง');
              }

              prizeOrders = result.data;
              prizeOrdersLoadError = null;
              return prizeOrders;
          } catch (error) {
              console.error('เกิดข้อผิดพลาดในการเชื่อมต่อ API:', error);
              prizeOrdersLoadError = error;
              prizeOrders = {};
              return prizeOrders;
          }

      }

      function getOrderedPrizeForTurn() {
          const slotKey = String((Number(dbTotalSpins) % 100) + 1);
          const orderedPrize = prizeOrders[slotKey];
          if (!orderedPrize?.product_name || !orderedPrize?.image_path) {
              return null;
          }

          return {
              ...orderedPrize,
              name: orderedPrize.product_name,
              image: orderedPrize.image_path,
          };
      }

      // const prizeOrdersReady = loadprize_orders();
      // prizeOrdersReady.then(() => console.log(prizeOrders))

      async function loadsponsorsFromDatabase() {
          try {
              const response = await fetch('/api/sponsors/inactive');
              const result = await response.json();

              //console.log("ข้อมูลที่ได้จาก API:", result);

              // เช็คว่าสำเร็จและมีข้อมูลส่งมาไหม
              if (result.success && result.data) {
                  let availableSponsorsList = result.data.map(item => ({
                      id: item.id,
                      sponsor_code: item.sponsor_code,
                      sponsor_name: item.sponsor_name,
                      image_path: item.image_path,
                      status: item.status
                  }));

                  //console.log("รายการผู้สนับสนุนที่แปลงแล้ว:", availableSponsorsList);

                  // นำตัวแปร availableSponsorsList ไปใช้งานต่อ เช่น แสดงผลบนหน้าจอ
                  return availableSponsorsList;
              } else {
                  console.error('ไม่พบข้อมูลผู้สนับสนุน');
                  return [];
              }
          } catch (error) {
              console.error('เกิดข้อผิดพลาดในการดึงข้อมูล:', error);
              return [];
          }
      }

      async function sponsors_stock() {
          try {
              const response = await fetch('/api/sponsor-ratios');
              const result = await response.json();

              if (result.success && Array.isArray(result.data)) {
                  return result.data.map(item => ({
                      code: item.sponsor_code,
                      quantity: Number(item.quantity)
                  }));

              } else {
                  throw new Error(result.message || 'ไม่สามารถโหลดข้อมูลสัดส่วนผู้สนับสนุนได้');
              }

          } catch (error) {
              console.error('เกิดข้อผิดพลาดในการเชื่อมต่อ:', error);
              return [];
          }
      }

      /* =====================================================
        เกมเซียมซี เสี่ยงโชค  (แนวตั้ง 1080 x 1920)
        ปรับแก้ของรางวัลได้ที่ตาราง STICKS ด้านล่าง (prize)
        ปรับเวลาได้ที่ค่าคงที่ LIMIT (วินาทีนับถอยหลัง)
        ===================================================== */
      const W = 1080,
        H = 1920;
      const LIMIT = 15; // เวลานับถอยหลัง (วินาที)
      const SHAKE_T = 3.4; // เวลาเขย่ากระบอก
      const POP_T = 1.5; // เวลาไม้เด้งออกมา
      const REVEAL_T = 2.8; // เวลาโชว์ไม้ที่ได้

      const FONT =
        "'Google Sans','Noto Sans Thai','Sarabun','Leelawadee UI','Tahoma',sans-serif";
      // โหลดฟอนต์ให้พร้อมสำหรับ canvas (Google Sans + Noto Sans Thai สำหรับตัวอักษรไทย)
      try {
        ["400", "600", "700", "800", "900"].forEach((w) => {
          document.fonts.load(`${w} 40px "Google Sans"`, "Aa0");
          document.fonts.load(`${w} 40px "Noto Sans Thai"`, "เซียมซี");
        });
      } catch (e) {}
      const EMOJI =
        '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

      /* ไม้เซียมซี 9 สี */
      const STICKS = [
        {
          id: "orange",
          name: "สีส้ม",
          a: "#ff9a1f",
          b: "#d96a00",
          text: "#fff",
        },
        {
          id: "red",
          name: "สีแดง",
          a: "#ee2c31",
          b: "#a00d12",
          text: "#fff",
        },
        {
          id: "green",
          name: "สีเขียว",
          a: "#3cc24a",
          b: "#1f8a2d",
          text: "#fff",
        },
        {
          id: "white",
          name: "สีขาว",
          a: "#ffffff",
          b: "#cfcfcf",
          text: "#8a1111",
        },
        {
          id: "brown",
          name: "สีน้ำตาล",
          a: "#9a6330",
          b: "#5a3414",
          text: "#fff",
        },
        {
          id: "gold",
          name: "สีทอง",
          a: "#ffd54a",
          b: "#c99700",
          text: "#7a1010",
        },
        {
          id: "pink",
          name: "สีชมพู",
          a: "#ff7fb5",
          b: "#d93d86",
          text: "#fff",
        },
        {
          id: "yellow",
          name: "สีเหลือง",
          a: "#fff04a",
          b: "#d6b800",
          text: "#7a3b00",
        },
        {
          id: "rainbow",
          name: "สีรุ้ง",
          a: "#ffffff",
          b: "#ffffff",
          text: "#fff",
        },
      ];

      /* ---------- helpers ---------- */
      const C = document.getElementById("c"),
        g = C.getContext("2d");
      const rnd = (a, b) => a + Math.random() * (b - a),
        ri = (n) => Math.floor(Math.random() * n);
      const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
      const eio = (t) =>
        t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const eob = (t) => {
        const c1 = 1.70158,
          c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      };
      const sstep = (t) => {
        t = clamp(t);
        return t * t * (3 - 2 * t);
      };

      function resize() {
        const s = Math.min(innerWidth / W, innerHeight / H);
        C.style.width = W * s + "px";
        C.style.height = H * s + "px";
      }
      addEventListener("resize", resize);
      resize();

      function text(str, x, y, size, color, opt = {}) {
        g.save();
        g.font = `${opt.weight || 800} ${size}px ${FONT}`;
        g.textAlign = opt.align || "center";
        g.textBaseline = "middle";
        g.globalAlpha = opt.alpha ?? 1;
        if (opt.shadow) {
          g.shadowColor = opt.shadow;
          g.shadowBlur = opt.blur || 20;
        }
        if (opt.stroke) {
          g.lineJoin = "round";
          g.lineWidth = opt.sw || size * 0.1;
          g.strokeStyle = opt.stroke;
          g.strokeText(str, x, y);
        }
        g.fillStyle = color;
        g.fillText(str, x, y);
        g.restore();
      }
      function fitText(str, x, y, maxW, size, color, opt = {}) {
        g.save();
        g.font = `${opt.weight || 800} ${size}px ${FONT}`;
        const w = g.measureText(str).width;
        g.restore();
        text(str, x, y, w > maxW ? (size * maxW) / w : size, color, opt);
      }
      function emoji(ch, x, y, size, alpha = 1) {
        g.save();
        g.font = `${size}px ${EMOJI}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.globalAlpha = alpha;
        g.fillText(ch, x, y);
        g.restore();
      }
      function drawPrize(prize, x, y, size) {
        if (prize.image) {
          if (!prize.imageElement) {
            prize.imageElement = new Image();
            prize.imageElement.src = prize.image;
          }
          const image = prize.imageElement;
          if (image.complete && image.naturalWidth > 0) {
            const scale = Math.min(
              size / image.naturalWidth,
              size / image.naturalHeight,
            );
            const width = image.naturalWidth * scale;
            const height = image.naturalHeight * scale;
            g.drawImage(image, x - width / 2, y - height / 2, width, height);
            return;
          }
        }
        emoji("🎁", x, y, size);
      }
      function pickPrize() {
        const availablePrizes = prizes.map((prize) => ({
          ...prize,
          weight: Number(prize.weight) > 0 ? Number(prize.weight) : 1,
        }));
        const totalWeight = availablePrizes.reduce(
          (total, prize) => total + prize.weight,
          0,
        );
        let selection = Math.random() * totalWeight;
        for (const prize of availablePrizes) {
          selection -= prize.weight;
          if (selection <= 0) return prize;
        }
        return availablePrizes[0];
      }
      function goldGrad(y0, y1) {
        const gr = g.createLinearGradient(0, y0, 0, y1);
        gr.addColorStop(0, "#fff6b0");
        gr.addColorStop(0.5, "#ffd54a");
        gr.addColorStop(1, "#d79a1a");
        return gr;
      }

      /* ---------- audio (WebAudio) ---------- */
      let AC = null;
      function ac() {
        if (!AC) {
          try {
            AC = new (window.AudioContext || window.webkitAudioContext)();
          } catch (e) {}
        }
        if (AC && AC.state === "suspended") {
          try {
            AC.resume();
          } catch (e) {}
        }
        return AC;
      }
      function tone(f, d, type = "sine", v = 0.15, when = 0) {
        const a = ac();
        if (!a) return;
        const o = a.createOscillator(),
          gn = a.createGain(),
          t0 = a.currentTime + when;
        o.type = type;
        o.frequency.value = f;
        gn.gain.setValueAtTime(v, t0);
        gn.gain.exponentialRampToValueAtTime(0.001, t0 + d);
        o.connect(gn);
        gn.connect(a.destination);
        o.start(t0);
        o.stop(t0 + d + 0.05);
      }
      function rattle() {
        const a = ac();
        if (!a) return;
        const len = Math.floor(a.sampleRate * 0.05),
          buf = a.createBuffer(1, len, a.sampleRate),
          d = buf.getChannelData(0);
        for (let i = 0; i < len; i++)
          d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const s = a.createBufferSource(),
          f = a.createBiquadFilter(),
          gn = a.createGain();
        s.buffer = buf;
        f.type = "bandpass";
        f.frequency.value = rnd(1500, 3500);
        gn.gain.value = 0.35;
        s.connect(f);
        f.connect(gn);
        gn.connect(a.destination);
        s.start();
      }
      function fanfare() {
        [523, 659, 784, 1047, 1319].forEach((f, i) =>
          tone(f, 0.35, "triangle", 0.16, i * 0.1),
        );
      }

      /* ---------- particles ---------- */
      let P = [];
      const PAL = [
        "#ffd54a",
        "#ff4d4d",
        "#ff9a1f",
        "#4be06a",
        "#5bc8ff",
        "#ff7fb5",
        "#ffffff",
      ];
      function burst(x, y, n, gold = false) {
        for (let i = 0; i < n; i++) {
          const a = rnd(0, Math.PI * 2),
            sp = rnd(250, 1100);
          P.push({
            x,
            y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 500,
            w: rnd(10, 24),
            h: rnd(6, 14),
            c: gold
              ? ["#ffd54a", "#fff6b0", "#ffb300"][ri(3)]
              : PAL[ri(PAL.length)],
            r: rnd(0, 6),
            vr: rnd(-12, 12),
            life: rnd(2.2, 4),
          });
        }
      }
      function rain() {
        P.push({
          x: rnd(0, W),
          y: -30,
          vx: rnd(-80, 80),
          vy: rnd(150, 350),
          w: rnd(10, 22),
          h: rnd(6, 12),
          c: PAL[ri(PAL.length)],
          r: rnd(0, 6),
          vr: rnd(-8, 8),
          life: 6,
        });
      }
      function updP(dt) {
        for (const p of P) {
          p.vy += 900 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.995;
          p.r += p.vr * dt;
          p.life -= dt;
        }
        P = P.filter((p) => p.life > 0 && p.y < H + 60);
      }
      function drawP() {
        for (const p of P) {
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.r);
          g.globalAlpha = clamp(p.life, 0, 1);
          g.fillStyle = p.c;
          g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          g.restore();
        }
      }

      /* ---------- game state ---------- */
      const S = {
        phase: "title",
        t: 0,
        result: null,
        auto: false,
        tick: 0,
        lastSec: 0,
        spawn: 0,
      };
      let T = 0;
      let roundPlayerName = "";
      let roundPrize = null;
      const decor = [];
      for (let i = 0; i < 15; i++) {
        const x = -130 + i * (260 / 14) + rnd(-6, 6);
        decor.push({
          x,
          tilt: (x / 130) * 0.2 + rnd(-0.04, 0.04),
          len: rnd(470, 540),
          st: STICKS[ri(STICKS.length)],
          n: ri(10),
          ph: rnd(0, 6.28),
        });
      }
      function go(p) {
        S.phase = p;
        S.t = 0;
      }
      function startWait() {
        S.auto = false;
        S.result = null;
        S.lastSec = 0;
        P = [];
        go("wait");
      }
      function startShake() {
        S.result = {
          st: STICKS[ri(STICKS.length)],
          prize: roundPrize,
          playerName: roundPlayerName,
          orderNo: (Number(dbTotalSpins) || 0) + 1,
          resultReady: false,
          saveError: false,
          n: ri(10),
        };
        S.tick = 0;
        go("shake");
      }
      async function recordGameResult(result) {
        try {
          if (result.prize.product_code) {
            const stockResult = await db
              .ref(`currentStock/${result.prize.name}`)
              .transaction((current) => (current || 0) - 1);
            if (!stockResult.committed) {
              throw new Error("ไม่สามารถตัดสต็อกรางวัลได้");
            }
          }

          const spinsResult = await db
            .ref("totalSpins")
            .transaction((count) => (count || 0) + 1);
          if (!spinsResult.committed) {
            throw new Error("ไม่สามารถบันทึกจำนวนรอบได้");
          }
          dbTotalSpins = Number(spinsResult.snapshot.val()) || result.orderNo;
          result.orderNo = dbTotalSpins;
        } catch (error) {
          result.saveError = true;
          console.error("ไม่สามารถอัปเดตสต็อกหรือจำนวนรอบใน Firebase ได้:", error);
        }

        try {
          const datetime = new Date().toLocaleString("th-TH", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          });
          const response = await fetch("/api/game-history", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderNo: result.orderNo,
              playerName: result.playerName,
              prize: result.prize.name,
              specialPrize: "-",
              datetime,
            }),
          });
          const savedResult = await response.json();
          if (!response.ok || !savedResult.success) {
            throw new Error(
              savedResult.message || `บันทึกประวัติไม่สำเร็จ (${response.status})`,
            );
          }
        } catch (error) {
          result.saveError = true;
          console.error("เกิดข้อผิดพลาดในการบันทึกประวัติการเล่น:", error);
        } finally {
          result.resultReady = true;
        }
      }
      let startingGame = false;
      async function action() {
        ac();
        const p = S.phase;
        if (p === "title") {
          if (startingGame) return;
          startingGame = true;
          try {
            await Promise.all([prizesReady, firebaseStateReady]);
            if (firebaseStateLoadError) throw firebaseStateLoadError;
            await loadprize_orders();
            if (prizeOrdersLoadError) throw prizeOrdersLoadError;
            if (prizeLoadError || !prizes.length) {
              throw prizeLoadError || new Error("ไม่พบรายการรางวัลที่เปิดใช้งาน");
            }
            if (!dbQueue.length) return;

            roundPlayerName = getCurrentPlayerName();
            roundPrize = getOrderedPrizeForTurn();
            if (!roundPrize) {
              console.warn(
                "ไม่พบรางวัลตามลำดับที่กำหนด ใช้การสุ่มจากรายการรางวัลที่เปิดใช้งานแทน",
              );
              roundPrize = pickPrize();
            }
            startWait();
          } catch (error) {
            console.error("ไม่สามารถเริ่มเกมได้:", error);
          } finally {
            startingGame = false;
          }
        } else if (p === "wait") {
          S.auto = false;
          startShake();
        } else if (p === "open" && S.t > 1.8 && S.result.resultReady) {
          removeCurrentPlayerFromQueue();
          P = [];
          go("title");
        }
      }
      addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " " || e.code === "Space") {
          e.preventDefault();
          if (!e.repeat) action();
        }
      });
      C.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        action();
      });

      /* ---------- update ---------- */
      function update(dt) {
        const p = S.phase;
        updP(dt);
        if (p === "wait") {
          if (S.t >= LIMIT) {
            S.auto = true;
            startShake();
            return;
          }
          const r = Math.ceil(LIMIT - S.t);
          if (r !== S.lastSec) {
            S.lastSec = r;
            if (r <= 5) tone(880, 0.1, "square", 0.06);
          }
        } else if (p === "shake") {
          S.tick -= dt;
          if (S.tick <= 0) {
            S.tick = 0.065;
            rattle();
          }
          if (S.t >= SHAKE_T) {
            go("pop");
            tone(660, 0.25, "triangle", 0.2);
            tone(990, 0.3, "triangle", 0.18, 0.08);
          }
        } else if (p === "pop") {
          if (S.t >= POP_T) {
            go("reveal");
            burst(540, 880, 90, true);
            fanfare();
          }
        } else if (p === "reveal") {
          if (S.t >= REVEAL_T) {
            go("trans");
            tone(400, 1, "sine", 0.12);
            tone(800, 1, "sine", 0.08);
            tone(1600, 1, "sine", 0.05);
          }
        } else if (p === "trans") {
          if (S.t >= 1.1) {
            go("open");
            recordGameResult(S.result).catch((error) => {
              S.result.saveError = true;
              S.result.resultReady = true;
              console.error("ไม่สามารถบันทึกผลเกมได้:", error);
            });
            burst(540, 800, 160);
            fanfare();
            tone(1568, 0.6, "triangle", 0.15, 0.5);
          }
        } else if (p === "open") {
          S.spawn -= dt;
          if (S.spawn <= 0) {
            S.spawn = 0.07;
            if (S.t > 1) rain();
          }
        }
      }
      const lerp = (a, b, t) => a + (b - a) * t;

      /* ---------- drawing: background ---------- */
      function lantern(x, len, sc, ph) {
        const sw = Math.sin(T * 1.3 + ph) * 0.06;
        g.save();
        g.translate(x, 0);
        g.rotate(sw);
        g.strokeStyle = "#ffd54a";
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, len);
        g.stroke();
        g.translate(0, len);
        g.scale(sc, sc);
        const gr = g.createRadialGradient(0, 40, 10, 0, 40, 90);
        gr.addColorStop(0, "#ff6a4d");
        gr.addColorStop(1, "#a8101a");
        g.fillStyle = "#e0a81a";
        g.fillRect(-26, 0, 52, 14);
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(0, 52, 70, 56, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "rgba(255,213,74,.6)";
        g.lineWidth = 3;
        for (const k of [-36, 0, 36]) {
          g.beginPath();
          g.ellipse(0, 52, Math.abs(k) + 8, 56, 0, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = "#e0a81a";
        g.fillRect(-26, 104, 52, 12);
        g.strokeStyle = "#ffd54a";
        g.lineWidth = 5;
        for (const k of [-14, 0, 14]) {
          g.beginPath();
          g.moveTo(k, 116);
          g.lineTo(k * 1.4, 170);
          g.stroke();
        }
        g.restore();
      }
      function drawBG() {
        const gr = g.createRadialGradient(540, 800, 100, 540, 900, 1300);
        gr.addColorStop(0, "#8c1319");
        gr.addColorStop(0.55, "#4d0a0e");
        gr.addColorStop(1, "#1c0305");
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
        // pattern
        g.save();
        g.globalAlpha = 0.07;
        g.strokeStyle = "#ffd54a";
        g.lineWidth = 3;
        for (let y = 60; y < 1560; y += 120)
          for (let x = ((y / 120) % 2) * 60; x < W + 60; x += 120) {
            g.beginPath();
            g.arc(x, y, 40, 0, Math.PI * 2);
            g.stroke();
            g.beginPath();
            g.arc(x, y, 20, 0, Math.PI * 2);
            g.stroke();
          }
        g.restore();
        lantern(110, 40, 0.8, 0);
        lantern(300, 10, 0.6, 1.5);
        lantern(780, 10, 0.6, 3);
        lantern(970, 40, 0.8, 4.5);
        // table
        const tb = g.createLinearGradient(0, 1560, 0, H);
        tb.addColorStop(0, "#5b2a12");
        tb.addColorStop(1, "#1d0b05");
        g.fillStyle = tb;
        g.fillRect(0, 1560, W, H - 1560);
        g.fillStyle = goldGrad(1552, 1566);
        g.fillRect(0, 1552, W, 12);
        g.save();
        g.globalAlpha = 0.12;
        g.strokeStyle = "#000";
        g.lineWidth = 3;
        for (let y = 1620; y < H; y += 70) {
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(W, y);
          g.stroke();
        }
        g.restore();
      }

      /* ---------- drawing: stick ---------- */
      function drawStick(x, y, len, w, st, num, rot = 0, sc = 1) {
        g.save();
        g.translate(x, y);
        g.rotate(rot);
        g.scale(sc, sc);
        g.beginPath();
        g.roundRect(-w / 2, -len, w, len, [
          w * 0.45,
          w * 0.45,
          w * 0.15,
          w * 0.15,
        ]);
        if (st.id === "rainbow") {
          const gr = g.createLinearGradient(0, -len, 0, 0);
          [
            "#ff3b3b",
            "#ff9a1f",
            "#ffe600",
            "#3ddc4a",
            "#2aa8ff",
            "#7b4bff",
            "#ff4fb8",
          ].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
          g.fillStyle = gr;
        } else {
          const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0);
          gr.addColorStop(0, st.b);
          gr.addColorStop(0.35, st.a);
          gr.addColorStop(1, st.b);
          g.fillStyle = gr;
        }
        g.fill();
        g.save();
        g.clip();
        g.fillStyle = "rgba(255,255,255,.28)";
        g.fillRect(-w * 0.32, -len, w * 0.16, len);
        g.restore();
        g.lineWidth = 3;
        g.strokeStyle = "rgba(0,0,0,.35)";
        g.stroke();
        g.font = `900 ${w * 0.85}px ${FONT}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const ty = -len + w * 1.0;
        if (st.text === "#fff") {
          g.lineJoin = "round";
          g.lineWidth = w * 0.1;
          g.strokeStyle = "rgba(0,0,0,.5)";
          g.strokeText(num, 0, ty);
        }
        g.fillStyle = st.text;
        g.fillText(num, 0, ty);
        g.restore();
      }

      /* ---------- drawing: cup ---------- */
      function drawCup(o) {
        const cx = 540,
          by = 1560 + (o.offY || 0);
        g.save();
        g.globalAlpha = o.alpha ?? 1;
        // shadow
        g.save();
        g.fillStyle = "rgba(0,0,0,.4)";
        g.beginPath();
        g.ellipse(cx, by + 8, 240, 32, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        g.translate(cx + (o.dx || 0), by);
        g.rotate(o.ang || 0);
        // interior
        g.fillStyle = "#240404";
        g.beginPath();
        g.ellipse(0, -640, 200, 38, 0, 0, Math.PI * 2);
        g.fill();
        // decor sticks
        const amp = o.amp || 0;
        for (const d of decor) {
          const dy = Math.sin(T * 40 + d.ph) * amp * 22;
          drawStick(
            d.x,
            -430 + dy,
            d.len,
            44,
            d.st,
            d.n,
            d.tilt + Math.sin(T * 30 + d.ph) * amp * 0.04,
            1,
          );
        }
        if (o.chosen) {
          const r = o.rise;
          drawStick(0, -430 - r * 350, 520, 44, S.result.st, S.result.n, 0, 1);
        }
        // body
        g.beginPath();
        g.moveTo(-200, -640);
        g.lineTo(200, -640);
        g.lineTo(165, -30);
        g.quadraticCurveTo(160, 0, 130, 0);
        g.lineTo(-130, 0);
        g.quadraticCurveTo(-160, 0, -165, -30);
        g.closePath();
        const bg = g.createLinearGradient(-200, 0, 200, 0);
        bg.addColorStop(0, "#7d0a12");
        bg.addColorStop(0.3, "#e33a2e");
        bg.addColorStop(0.6, "#b3121b");
        bg.addColorStop(1, "#690812");
        g.fillStyle = bg;
        g.fill();
        g.save();
        g.clip();
        g.fillStyle = goldGrad(-640, -560);
        g.fillRect(-210, -620, 420, 48);
        g.fillStyle = goldGrad(-90, 0);
        g.fillRect(-210, -80, 420, 36);
        g.fillStyle = "rgba(255,255,255,.14)";
        g.fillRect(-150, -640, 34, 640);
        g.restore();
        // emblem
        g.beginPath();
        g.arc(0, -340, 100, 0, Math.PI * 2);
        g.fillStyle = goldGrad(-440, -240);
        g.fill();
        g.beginPath();
        g.arc(0, -340, 82, 0, Math.PI * 2);
        g.fillStyle = "#a8101a";
        g.fill();
        g.font = `900 120px "Noto Serif SC","Songti SC","SimSun",serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = "#ffd54a";
        g.fillText("福", 0, -336);
        text("เซียมซี", 0, -190, 56, "#ffd54a", { stroke: "rgba(80,0,0,.6)" });
        g.restore();
      }

      /* ---------- drawing: rays / timer ---------- */
      function rays(x, y, len, color, a = 0.25, n = 16) {
        g.save();
        g.translate(x, y);
        g.rotate(T * 0.35);
        g.fillStyle = color;
        g.globalAlpha = a;
        for (let i = 0; i < n; i++) {
          g.rotate((Math.PI * 2) / n);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(len, -len * 0.11);
          g.lineTo(len, len * 0.11);
          g.closePath();
          g.fill();
        }
        g.restore();
      }
      function drawTimer(rem) {
        const cx = 540,
          cy = 270,
          r = 140,
          urgent = rem <= 5;
        g.save();
        g.fillStyle = "rgba(0,0,0,.45)";
        g.beginPath();
        g.arc(cx, cy, r + 16, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 26;
        g.strokeStyle = "rgba(255,255,255,.15)";
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = urgent ? "#ff4d4d" : "#ffd54a";
        g.lineCap = "round";
        g.beginPath();
        g.arc(
          cx,
          cy,
          r,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * clamp(rem / LIMIT),
        );
        g.stroke();
        g.restore();
        const sc = urgent
          ? 1 + 0.12 * Math.max(0, Math.sin((rem % 1) * Math.PI))
          : 1;
        g.save();
        g.translate(cx, cy);
        g.scale(sc, sc);
        text(String(Math.ceil(rem)), 0, 6, 150, urgent ? "#ff6a6a" : "#fff", {
          stroke: "rgba(0,0,0,.5)",
        });
        g.restore();
        text("เวลาที่เหลือ (วินาที)", 540, 80, 48, "#ffe9a8", { weight: 700 });
      }
      function blink(str, y, size) {
        const a = 0.55 + 0.45 * Math.sin(T * 5);
        text(str, 540, y, size, "#ffd54a", {
          alpha: a,
          stroke: "rgba(60,0,0,.8)",
          shadow: "#ff9a1f",
          blur: 24,
        });
      }

      /* ---------- drawing: prize scene (white light -> prize) ---------- */
      function drawPrizeScene() {
        const t = S.t,
          res = S.result,
          px = 540,
          py = 800;
        // warm glow behind prize
        const rg = g.createRadialGradient(px, py, 10, px, py, 760);
        rg.addColorStop(0, "rgba(255,245,170,.9)");
        rg.addColorStop(1, "rgba(255,200,50,0)");
        g.fillStyle = rg;
        g.fillRect(0, 0, W, H);
        rays(px, py, 1200, "#ffe27a", 0.3 * clamp(t / 0.6));
        // prize
        const e = clamp((t - 0.15) / 1.0);
        const y =
          py + (1 - eob(e)) * 180 + (e >= 1 ? Math.sin(T * 2.5) * 10 : 0);
        g.save();
        g.shadowColor = "rgba(255,255,255,.9)";
        g.shadowBlur = 60;
        drawPrize(res.prize, px, y, 460 * clamp(e * 1.4));
        g.restore();
        // fading white light
        if (t < 1.1) {
          g.fillStyle = `rgba(255,255,255,${1 - sstep(t / 1.1)})`;
          g.fillRect(0, 0, W, H);
        }
        if (t > 0.9) {
          const k = eob(clamp((t - 0.9) / 0.5));
          g.save();
          g.translate(540, 210);
          g.scale(k, k);
          text("🎉 ยินดีด้วย! 🎉", 0, 0, 110, "#ffd54a", {
            stroke: "rgba(60,0,0,.85)",
            shadow: "#ff9a1f",
          });
          g.restore();
          fitText(
            `คุณ ${formatDisplayName(res.playerName)} ได้รับ`,
            540,
            340,
            900,
            70,
            "#fff",
            {
              alpha: clamp((t - 1.1) / 0.4),
              stroke: "rgba(0,0,0,.5)",
            },
          );
        }
        if (t > 1.2) {
          const a = clamp((t - 1.2) / 0.4);
          fitText(res.prize.name, 540, 1220, 960, 100, "#ffd54a", {
            alpha: a,
            stroke: "rgba(60,0,0,.9)",
            shadow: "#000",
            blur: 12,
          });
          text(
            `ไม้เซียมซี${res.st.name} · หมายเลข ${res.n}`,
            540,
            1330,
            54,
            "#fff",
            { alpha: a, weight: 600 },
          );
        }
        if (t > 1.8) {
          text("— จบเกม —", 540, 1740, 50, "#ffe9a8", { weight: 700 });
          const nextHint = res.resultReady
            ? "กด ENTER / SPACEBAR เพื่อไปผู้เล่นถัดไป"
            : "กำลังบันทึกผลรางวัล...";
          blink(nextHint, 1830, 54);
          if (res.saveError) {
            text("บันทึกข้อมูลบางส่วนไม่สำเร็จ", 540, 1650, 34, "#ffb9a8", {
              weight: 700,
            });
          }
        }
      }

      /* ---------- drawing: reveal scene ---------- */
      function drawReveal() {
        const res = S.result,
          t = S.t;
        rays(540, 860, 1200, "#ffd54a", 0.22);
        const k = eob(clamp(t / 0.5));
        g.save();
        g.translate(540, 170);
        g.scale(k, k);
        text("ได้ไม้เซียมซีแล้ว!", 0, 0, 96, "#ffd54a", {
          stroke: "rgba(60,0,0,.85)",
          shadow: "#ff9a1f",
        });
        g.restore();
        const sc = 1.8;
        g.save();
        g.translate(540, 862 + Math.sin(T * 3) * 6);
        g.scale(sc, sc);
        drawStick(0, 260, 520, 44, res.st, res.n, 0, 1);
        g.restore();
        // soft glow ring at the stick top
        const a = clamp(t / 0.6);
        g.save();
        g.globalAlpha = a;
        // color chip
        g.beginPath();
        g.roundRect(160, 1425, 760, 120, 60);
        g.fillStyle = "rgba(0,0,0,.45)";
        g.fill();
        g.beginPath();
        g.arc(240, 1485, 34, 0, Math.PI * 2);
        if (res.st.id === "rainbow") {
          const gr = g.createLinearGradient(206, 0, 274, 0);
          ["#ff3b3b", "#ffe600", "#3ddc4a", "#2aa8ff", "#ff4fb8"].forEach(
            (c, i, a) => gr.addColorStop(i / 4, c),
          );
          g.fillStyle = gr;
        } else g.fillStyle = res.st.a;
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = "#fff";
        g.stroke();
        g.restore();
        text("ไม้เซียมซี" + res.st.name, 590, 1486, 70, "#fff", {
          alpha: a,
          stroke: "rgba(0,0,0,.5)",
        });
        text("หมายเลข " + res.n, 540, 1650, 130, "#ffd54a", {
          alpha: a,
          stroke: "rgba(60,0,0,.85)",
          shadow: "#ff9a1f",
        });
      }

      /* ---------- white light transition ---------- */
      function whiteLight(k) {
        const r = lerp(60, 1500, k * k);
        const rg = g.createRadialGradient(540, 860, 0, 540, 860, r);
        rg.addColorStop(0, "rgba(255,255,255,1)");
        rg.addColorStop(0.6, `rgba(255,255,255,${0.9 * k + 0.1})`);
        rg.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = rg;
        g.fillRect(0, 0, W, H);
        if (k > 0.7) {
          g.fillStyle = `rgba(255,255,255,${(k - 0.7) / 0.3})`;
          g.fillRect(0, 0, W, H);
        }
      }

      /* ---------- main draw ---------- */
      function draw() {
        const p = S.phase,
          t = S.t;
        drawBG();
        if (p === "title") {
          drawCup({ ang: Math.sin(T * 1.6) * 0.03, amp: 0.05 });
          text("เขย่าเสี่ยงโชค", 540, 190, 110, "#fff", {
            stroke: "rgba(0,0,0,.5)",
          });
          const invite = dbQueue.length
            ? `เชิญคุณ ${formatDisplayName(getCurrentPlayerName())}`
            : "ลงทะเบียนลุ้นรับของรางวัล";
          text(invite, 540, 320, 70, "#ffe9a8", {
            stroke: "rgba(0,0,0,.5)",
            weight: 700,
          });
          const titleHint = startingGame
            ? "กำลังโหลดข้อมูลเกม..."
            : prizeLoadError || prizeOrdersLoadError || firebaseStateLoadError
              ? "โหลดข้อมูลเกมไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ"
              : !dbQueue.length
                ? "รอผู้เล่นลงทะเบียน..."
                : "";
          blink(titleHint, 1750, 62);
          text("", 540, 1835, 40, "#ffe9a8", {
            alpha: 0.7,
            weight: 600,
          });
        } else if (p === "wait") {
          const rem = Math.max(0, LIMIT - t),
            urgent = rem <= 5;
          const ang = urgent
            ? Math.sin(T * 34) * 0.035 * (1 - rem / 5)
            : Math.sin(T * 2) * 0.02;
          drawCup({ ang, amp: urgent ? 0.15 : 0.05 });
          drawTimer(rem);
          blink("กด ENTER / SPACEBAR เพื่อเขย่า!", 1740, 66);
          text("ถ้าไม่กด ระบบจะเขย่าให้อัตโนมัติ", 540, 1835, 40, "#ffe9a8", {
            alpha: 0.75,
            weight: 600,
          });
        } else if (p === "shake") {
          const env = clamp(t / 0.3) * (1 - sstep((t - (SHAKE_T - 0.5)) / 0.5));
          const ang = Math.sin(t * 36) * 0.16 * env,
            dx = Math.sin(t * 52) * 18 * env;
          const rise = sstep((t - 1.8) / 1.4);
          drawCup({ ang, dx, amp: env, chosen: true, rise });
          text(
            S.auto ? "หมดเวลา! เขย่าให้อัตโนมัติ" : "กำลังเขย่า...",
            540,
            150,
            76,
            "#ffd54a",
            { stroke: "rgba(60,0,0,.85)", shadow: "#ff9a1f" },
          );
          text("ลุ้นไม้เซียมซี...", 540, 1740, 64, "#fff", {
            alpha: 0.5 + 0.5 * Math.sin(T * 8),
          });
        } else if (p === "pop") {
          const e = eio(clamp(t / POP_T));
          drawCup({ offY: e * 700, alpha: 1 - e * 0.8 });
          const by = 780 + 550 * e - Math.sin(Math.PI * e) * 380,
            s = 1 + 0.8 * e,
            rot = e * Math.PI * 2;
          g.save();
          g.translate(540, by - s * 260);
          g.rotate(rot);
          g.scale(s, s);
          drawStick(0, 260, 520, 44, S.result.st, S.result.n, 0, 1);
          g.restore();
          text("ไม้เด้งออกมาแล้ว!", 540, 150, 84, "#ffd54a", {
            stroke: "rgba(60,0,0,.85)",
            shadow: "#ff9a1f",
          });
        } else if (p === "reveal" || p === "trans") {
          drawReveal();
          if (p === "trans") {
            whiteLight(clamp(t / 1.0));
          }
        } else {
          // open
          drawPrizeScene();
        }
        drawP();
      }

      /* ---------- loop ---------- */
      let last = performance.now();
      function frame(ts) {
        const dt = Math.min(0.05, (ts - last) / 1000);
        last = ts;
        S.t += dt;
        T += dt;
        update(dt);
        draw();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
