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
    let prizeOrders = {};
    let sponsors = [];
    let stockList = [];

    function normalizeQueue(queueData) {
        if (Array.isArray(queueData)) {
            return queueData
                .map((item) => (typeof item === 'object' && item !== null && item.name ? item.name : String(item || '')))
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

    function getQueuedPlayerNames() {
        return [...new Set(dbQueue.map(name => String(name || '').trim()).filter(Boolean))];
    }

    function getCurrentPlayerName() {
        return getQueuedPlayerNames()[0] || 'ลงทะเบียนลุ้นรางวัล';
    }

    function removeCurrentPlayerFromQueue() {
        if (!dbQueue.length) return Promise.resolve();

        const nextQueue = [...new Set(dbQueue)].slice(1);
        const queueObject = {};
        nextQueue.forEach((name, index) => {
            queueObject[index] = {
                name,
                status: 'waiting',
                timestamp: Date.now(),
            };
        });

        return db.ref('customerQueue').set(queueObject).then(() => {
            dbQueue = nextQueue;
            updateCurrentPlayerBadge();
        }).catch((error) => {
            console.error('ไม่สามารถอัปเดตคิวผู้เล่นได้:', error);
            throw error;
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

// ฟังก์ชันสำหรับดึงข้อมูลรางวัลจากฐานข้อมูล
async function loadPrizesFromDatabase() {
    try {
        const response = await fetch('/api/prizes');
        if (!response.ok) {
            throw new Error(`โหลดรายการรางวัลไม่สำเร็จ (${response.status})`);
        }
        const result = await response.json();

        if (result.success && result.data) {
            // กรองเอาเฉพาะรายการที่ status เป็น 'on' มาเก็บไว้
            let availablePrizesList = result.data
                .filter(item => item.status === 'on')
                .map(item => ({
                    ...item,
                    name: item.product_name,
                    image: item.image_path,
                }));
            prizes = availablePrizesList;
            //console.log("โหลดและกรองรายการรางวัลสำเร็จ:", prizes);                
        } else {
            console.error('ไม่สามารถโหลดข้อมูลรางวัลได้', result);
        }
    } catch (error) {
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

async function loadGameHistoryCount() {
    const response = await fetch('/api/game-history/count');
    if (!response.ok) {
        throw new Error(`โหลดจำนวนประวัติการเล่นไม่สำเร็จ (${response.status})`);
    }

    const result = await response.json();
    const total = Number(result.total);
    if (!result.success || !Number.isInteger(total) || total < 0) {
        throw new Error(result.message || 'รูปแบบจำนวนประวัติการเล่นไม่ถูกต้อง');
    }

    return total;
}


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

const sponsorDataReady = Promise.all([
    loadsponsorsFromDatabase(),
    sponsors_stock(),
]).then(([loadedSponsors, loadedStock]) => {
    sponsors = loadedSponsors;
    stockList = loadedStock;
});

async function drawSpecialSponsor() {
    const template = stockList
        .filter(({ code, quantity }) =>
            sponsors.some(item => item.sponsor_code === code) &&
            Number.isInteger(quantity) &&
            quantity > 0
        )
        .sort((a, b) => a.code.localeCompare(b.code));
    const totalQuantity = template.reduce((total, item) => total + item.quantity, 0);

    if (totalQuantity !== 100) {
        console.error(`สัดส่วนผู้สนับสนุนต้องรวมเป็น 100 (ปัจจุบัน ${totalQuantity})`);
        return null;
    }

    const completedSpins = Number(dbTotalSpins) || 0;
    const cycle = Math.floor(completedSpins / 100);
    const drawIndex = completedSpins % 100;
    const signature = JSON.stringify(template);
    const initialPool = template.flatMap(({ code, quantity }) => Array(quantity).fill(code));
    const cycleRef = db.ref(`sponsorDrawCycles/${cycle}`);

    try {
        const transaction = await cycleRef.transaction(current => {
            let picks = current?.signature === signature && Array.isArray(current.picks)
                ? [...current.picks]
                : [];
            let remainingPool = [...initialPool];

            for (const code of picks) {
                const poolIndex = remainingPool.indexOf(code);
                if (poolIndex === -1) {
                    picks = [];
                    remainingPool = [...initialPool];
                    break;
                }
                remainingPool.splice(poolIndex, 1);
            }

            while (picks.length <= drawIndex) {
                const randomIndex = Math.floor(Math.random() * remainingPool.length);
                picks.push(remainingPool.splice(randomIndex, 1)[0]);
            }

            return { signature, picks };
        });

        if (!transaction.committed) {
            throw new Error('ไม่สามารถบันทึกลำดับการสุ่มผู้สนับสนุนได้');
        }

        const sponsorCode = transaction.snapshot.val()?.picks?.[drawIndex];
        return sponsors.find(item => item.sponsor_code === sponsorCode) || null;
    } catch (error) {
        console.error('เกิดข้อผิดพลาดในการสุ่มผู้สนับสนุน:', error);
        return null;
    }
}

function getOrderedPrizeForTurn(orderNo) {
    const slotKey = String(((Number(orderNo) - 1) % 100) + 1);
    const orderedPrize = prizeOrders[slotKey];
    if (!orderedPrize?.product_name || !orderedPrize?.image_path) {
        return {
            created_at: "datetime",
            id: 4,
            image: "/img/prize-67XWF0.png",
            image_path: "/img/prize-67XWF0.png",
            name: "พวงกุญแจ",
            product_code: "67XWF0",
            product_name: "พวงกุญแจ",
            status: "on",
        };
    }

    return {
        ...orderedPrize,
        name: orderedPrize.product_name,
        image: orderedPrize.image_path,
    };
}

  (() => {
     
     "use strict";
      /* ============================================================
      เกมเก็บของขวัญ  —  หน้าจอแนวตั้ง 1080 x 1980
      รางวัลจะเลือกตามลำดับที่กำหนดไว้ใน prize orders
      ============================================================ */
      const W = 1080,
        H = 1980;
      const GAME_TIME = 15;
      const POP = 0.25; // เปิดกล่องทันที (ไม่มีช่วงลุ้น)
      const REPLAY_AT = POP + 2.4; // วินาที
      const cv = document.getElementById("c");
      const ctx = cv.getContext("2d");
      cv.width = W;
      cv.height = H;
      function fit() {
        const s = Math.min(innerWidth / W, innerHeight / H);
        cv.style.width = Math.floor(W * s) + "px";
        cv.style.height = Math.floor(H * s) + "px";
      }
      addEventListener("resize", fit);
      fit();
      cv.focus();

      /* ---------- สีกล่อง + รางวัล (แก้ไขได้) ---------- */
      const GIFTS = {
        gif1: {
          th: "ทอง",
          base: ["#e8a12c", "#8a4a08"],
          rib: "#ffd45a",
          glow: "#ffb52e",
          image: "/gift_game/gif1.png",
          prize: { icon: "🏆" },
        },
        gif2: {
          th: "น้ำเงิน",
          base: ["#3d32d8", "#171078"],
          rib: "#ffd45a",
          glow: "#6a63ff",
          image: "/gift_game/gif2.png",
          prize: { icon: "🎁" },
        },
        gif3: {
          th: "ขาว",
          base: ["#ffffff", "#aeb8dc"],
          rib: "#5b68d8",
          glow: "#aebfff",
          image: "/gift_game/gif3.png",
          prize: { icon: "🎟️" },
        },
      };
      const KEYS = Object.keys(GIFTS);
      const FONT = "'Google Sans','Noto Sans Thai',sans-serif";
      // โหลดฟอนต์ให้พร้อมก่อนใช้วาดบน canvas
      try {
        ["500", "700", "800"].forEach((w) => {
          document.fonts.load(`${w} 40px 'Google Sans'`);
          document.fonts.load(`${w} 40px 'Noto Sans Thai'`, "ก");
        });
      } catch (e) {}
      const EMOJI =
        "'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif";

      /* ---------- ตัวช่วย ---------- */
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const lerp = (a, b, t) => a + (b - a) * t;
      const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
      const easeInQuad = (x) => {
        x = clamp(x, 0, 1);
        return x * x;
      };
      const easeOutBack = (x) => {
        x = clamp(x, 0, 1);
        const c1 = 1.70158,
          c3 = c1 + 1;
        return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
      };
      const easeInOut = (x) => {
        x = clamp(x, 0, 1);
        return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
      };
      const rnd = (a, b) => a + Math.random() * (b - a);

      function rr(c, x, y, w, h, r) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.arcTo(x + w, y, x + w, y + h, r);
        c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r);
        c.arcTo(x, y, x + w, y, r);
        c.closePath();
      }
      function txt(s, x, y, size, color = "#fff", o = {}) {
        ctx.save();
        ctx.font = `${o.w || 700} ${size}px ${o.emoji ? EMOJI : FONT}`;
        ctx.textAlign = o.a || "center";
        ctx.textBaseline = "middle";
        if (o.alpha != null) ctx.globalAlpha = o.alpha;
        if (o.shadow) {
          ctx.shadowColor = o.shadow;
          ctx.shadowBlur = o.blur || 20;
        }
        if (o.stroke) {
          ctx.lineWidth = o.sw || 8;
          ctx.strokeStyle = o.stroke;
          ctx.lineJoin = "round";
          ctx.strokeText(s, x, y);
        }
        ctx.fillStyle = color;
        ctx.fillText(s, x, y);
        ctx.restore();
      }
      function glowOf(key) {
        return key === "rainbow"
          ? `hsl(${(T * 120) % 360} 100% 65%)`
          : GIFTS[key].glow;
      }

      /* ---------- เสียง (สังเคราะห์ง่าย ๆ กด M เพื่อปิด/เปิด) ---------- */
      let AC = null,
        muted = false;
      function audio() {
        try {
          AC = AC || new (window.AudioContext || window.webkitAudioContext)();
          if (AC.state === "suspended") AC.resume();
        } catch (e) {}
      }
      function tone(f, d = 0.15, type = "sine", v = 0.12, delay = 0) {
        try {
          if (!AC || muted) return;
          const t = AC.currentTime + delay,
            o = AC.createOscillator(),
            g = AC.createGain();
          o.type = type;
          o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(v, t + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d);
          o.connect(g);
          g.connect(AC.destination);
          o.start(t);
          o.stop(t + d + 0.02);
        } catch (e) {}
      }

      /* ---------- วาดกล่องของขวัญ ---------- */
      function giftFill(c, key, s) {
        const g = c.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
        if (key === "rainbow") {
          const h = (T * 120) % 360;
          for (let i = 0; i <= 6; i++)
            g.addColorStop(i / 6, `hsl(${(h + i * 60) % 360} 90% 58%)`);
        } else {
          g.addColorStop(0, GIFTS[key].base[0]);
          g.addColorStop(1, GIFTS[key].base[1]);
        }
        return g;
      }
      function ribOf(key) {
        return key === "rainbow" ? "#ffffff" : GIFTS[key].rib;
      }

      function drawBody(c, s, key) {
        if (GIFT_IMAGES[key]?.complete && GIFT_IMAGES[key].naturalWidth) {
          const size = s * 1.3;
          c.drawImage(GIFT_IMAGES[key], -size / 2, -size / 2, size, size);
          return;
        }
        c.save();
        rr(c, -s / 2, -s * 0.28, s, s * 0.78, s * 0.05);
        c.fillStyle = giftFill(c, key, s);
        c.fill();
        c.save();
        c.clip();
        const sh = c.createLinearGradient(-s / 2, 0, s / 2, 0);
        sh.addColorStop(0, "rgba(255,255,255,.35)");
        sh.addColorStop(0.4, "rgba(255,255,255,0)");
        sh.addColorStop(1, "rgba(0,0,0,.22)");
        c.fillStyle = sh;
        c.fillRect(-s / 2, -s * 0.28, s, s * 0.78);
        c.fillStyle = ribOf(key);
        c.fillRect(-s * 0.09, -s * 0.28, s * 0.18, s * 0.78);
        c.fillStyle = "rgba(0,0,0,.12)";
        c.fillRect(s * 0.09, -s * 0.28, s * 0.03, s * 0.78);
        c.restore();
        rr(c, -s / 2, -s * 0.28, s, s * 0.78, s * 0.05);
        c.lineWidth = Math.max(2, s * 0.012);
        c.strokeStyle = "rgba(0,0,0,.28)";
        c.stroke();
        c.restore();
      }
      function drawLid(c, s, key, bow = true) {
        if (GIFT_IMAGES[key]) return;
        c.save();
        rr(c, -s * 0.56, -s * 0.5, s * 1.12, s * 0.24, s * 0.05);
        c.fillStyle = giftFill(c, key, s);
        c.fill();
        c.save();
        c.clip();
        const sh = c.createLinearGradient(0, -s * 0.5, 0, -s * 0.26);
        sh.addColorStop(0, "rgba(255,255,255,.4)");
        sh.addColorStop(1, "rgba(0,0,0,.18)");
        c.fillStyle = sh;
        c.fillRect(-s * 0.56, -s * 0.5, s * 1.12, s * 0.24);
        c.fillStyle = ribOf(key);
        c.fillRect(-s * 0.09, -s * 0.5, s * 0.18, s * 0.24);
        c.restore();
        rr(c, -s * 0.56, -s * 0.5, s * 1.12, s * 0.24, s * 0.05);
        c.lineWidth = Math.max(2, s * 0.012);
        c.strokeStyle = "rgba(0,0,0,.28)";
        c.stroke();
        if (bow) {
          const rc = ribOf(key);
          for (const sg of [-1, 1]) {
            c.save();
            c.translate(sg * s * 0.15, -s * 0.55);
            c.rotate(sg * 0.5);
            c.beginPath();
            c.ellipse(0, 0, s * 0.17, s * 0.095, 0, 0, Math.PI * 2);
            c.fillStyle = rc;
            c.fill();
            c.lineWidth = Math.max(2, s * 0.012);
            c.strokeStyle = "rgba(0,0,0,.3)";
            c.stroke();
            c.restore();
          }
          c.beginPath();
          c.arc(0, -s * 0.54, s * 0.065, 0, Math.PI * 2);
          c.fillStyle = rc;
          c.fill();
          c.stroke();
        }
        c.restore();
      }
      function drawGift(c, x, y, s, key, rot) {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        c.shadowColor = "rgba(0,0,0,.35)";
        c.shadowBlur = 18;
        c.shadowOffsetY = 8;
        drawBody(c, s, key);
        c.shadowColor = "transparent";
        drawLid(c, s, key);
        if (GIFT_IMAGES[key]?.complete && GIFT_IMAGES[key].naturalWidth) {
          // รูปกล่อง PNG ถูกวาดใน drawBody แล้ว
        } else if (key === "gold" || key === "rainbow" || key === "silver") {
          // ประกาย
          const a = (Math.sin(T * 6 + x) + 1) / 2;
          c.fillStyle = `rgba(255,255,255,${0.35 + a * 0.5})`;
          c.beginPath();
          c.arc(-s * 0.3, -s * 0.1, s * 0.045, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }

      /* ---------- อนุภาค ---------- */
      const P = [];
      const FEST = [
        "#ff4d6d",
        "#ffd24a",
        "#4dd2ff",
        "#6dff9d",
        "#c79bff",
        "#ff9ccb",
        "#ffffff",
      ];
      function burst(x, y, n, colors = FEST, o = {}) {
        const sp = o.sp || 750,
          g = o.g == null ? 900 : o.g,
          life = o.life || 1.5;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2,
            v = sp * (0.3 + Math.random() * 0.7);
          P.push({
            x,
            y,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v - sp * 0.35,
            g,
            life: life * (0.6 + Math.random() * 0.6),
            s: rnd(10, 24),
            col: colors[(Math.random() * colors.length) | 0],
            rot: Math.random() * 6,
            vr: rnd(-9, 9),
            circ: Math.random() < 0.3,
          });
        }
      }
      function updateParticles(dt) {
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i];
          p.vy += p.g * dt;
          p.vx *= 1 - 0.6 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          p.life -= dt;
          if (p.life <= 0 || p.y > H + 80) P.splice(i, 1);
        }
      }
      function drawParticles() {
        for (const p of P) {
          ctx.save();
          ctx.globalAlpha = clamp(p.life / 0.4, 0, 1);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.col;
          if (p.circ) {
            ctx.beginPath();
            ctx.arc(0, 0, p.s * 0.4, 0, Math.PI * 2);
            ctx.fill();
          } else ctx.fillRect(-p.s / 2, -p.s * 0.28, p.s, p.s * 0.56);
          ctx.restore();
        }
      }

      /* ---------- พื้นหลัง ---------- */
      const stars = Array.from({ length: 90 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        r: rnd(1, 3.2),
        ph: Math.random() * 6,
      }));
      const snow = Array.from({ length: 60 }, () => ({
        x: Math.random() * W,
        y: Math.random() * H,
        r: rnd(2, 6),
        v: rnd(30, 90),
        ph: Math.random() * 6,
      }));
      function drawSnow() {
        ctx.save();
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = "#fff";
        for (const f of snow) {
          ctx.beginPath();
          ctx.arc(f.x + Math.sin(T + f.ph) * 20, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      function drawPlayBg() {
        if (playBackgroundImage.complete && playBackgroundImage.naturalWidth) {
          ctx.drawImage(playBackgroundImage, 0, 0, W, H);
        } else {
          ctx.fillStyle = "#09072a";
          ctx.fillRect(0, 0, W, H);
        }
        for (const s of stars) {
          ctx.globalAlpha = 0.4 + (0.6 * (Math.sin(T * 2 + s.ph) + 1)) / 2;
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        drawSnow();
        ctx.globalAlpha = 1;
        const fg = ctx.createRadialGradient(W / 2, H, 50, W / 2, H, 700);
        fg.addColorStop(0, "rgba(255,200,120,.35)");
        fg.addColorStop(1, "rgba(255,200,120,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(0, H - 700, W, 700);
      }

      /* ---------- กล่องรับของขวัญ ---------- */
      const BW = 420,
        BWB = 290,
        BH = 299,
        RIM = H - 350;
      let bx = W / 2,
        bvel = 0,
        bounceT = 99;
      const rewardBoxImage = new Image();
      rewardBoxImage.src = "/gift_game/bok.png";
      const GIFT_IMAGES = {};
      Object.entries(GIFTS).forEach(([key, gift]) => {
        const image = new Image();
        image.src = gift.image;
        GIFT_IMAGES[key] = image;
      });
      const titleBackgroundImage = new Image();
      titleBackgroundImage.src = "/gift_game/bg1.png";
      const playBackgroundImage = new Image();
      playBackgroundImage.src = "/gift_game/bg2.png";
      const resultBackgroundImage = new Image();
      resultBackgroundImage.src = "/gift_game/bg3.jpg";

      function basketBack() {
        return;
      }
      function basketFront() {
        const sq = Math.sin(bounceT * 24) * Math.exp(-bounceT * 6) * 0.16;
        ctx.save();
        ctx.translate(bx, RIM + BH);
        ctx.scale(1 - sq * 0.5, 1 + sq);
        ctx.translate(0, -BH);
        ctx.shadowColor = "rgba(0,0,0,.5)";
        ctx.shadowBlur = 30;
        ctx.shadowOffsetY = 12;
        if (rewardBoxImage.complete && rewardBoxImage.naturalWidth) {
          ctx.drawImage(rewardBoxImage, -BW / 2, 0, BW, BH);
        } else {
          ctx.beginPath();
          ctx.moveTo(-BW / 2, 0);
          ctx.lineTo(BW / 2, 0);
          ctx.lineTo(BWB / 2, BH);
          ctx.lineTo(-BWB / 2, BH);
          ctx.closePath();
          const g = ctx.createLinearGradient(-BW / 2, 0, BW / 2, 0);
          g.addColorStop(0, "#1fa0ab");
          g.addColorStop(0.5, "#146b7c");
          g.addColorStop(1, "#0b4352");
          ctx.fillStyle = g;
          ctx.fill();
        }
        ctx.shadowColor = "transparent";
        ctx.restore();
      }

      /* ---------- สถานะเกม ---------- */
      let st = "title"; // title | play | catch | wipe | open
      let T = 0,
        timeLeft = GAME_TIME,
        moved = false,
        spawnT = 0,
        lastSec = 99;
      let roundPlayerName = "";
      let roundPrize = null;
      let roundResult = null;
      let roundOrderNo = 0;
      let roundPrizeImage = null;
      let roundSpecialSponsorImage = null;
      let gifts = [],
        caught = null,
        ct = 0,
        wt = 0,
        ot = 0,
        prizeKey = "gif1";
      let luckySpawned = false,
        banner = null;
      let tickT = 0,
        popped = false;
      const keys = {};
      let ptrTarget = null;
      let startingGame = false;
      let finishingRound = false;
      let gameStatus = "";
      let queueUpdateError = false;

      db.ref().on(
        "value",
        (snapshot) => {
          const data = snapshot.val() || {};
          dbQueue = normalizeQueue(data.customerQueue || {});
          dbStock = data.currentStock || {};
          dbTotalSpins = data.totalSpins || 0;
          if (
            getQueuedPlayerNames().length &&
            gameStatus === "ยังไม่มีรายชื่อผู้เล่น กรุณาลงทะเบียนก่อนเริ่มเกม"
          ) {
            gameStatus = "";
          }
          firebaseStateLoadError = null;
          updateCurrentPlayerBadge();
          resolveFirebaseStateReady();
        },
        (error) => {
          firebaseStateLoadError = error;
          console.error("ไม่สามารถโหลดสถานะเกมจาก Firebase ได้:", error);
          resolveFirebaseStateReady();
        },
      );

      async function startGame() {
        if (startingGame) return;

        startingGame = true;
        gameStatus = "";
        audio();
        try {
          const [nextOrderNo] = await Promise.all([
            loadGameHistoryCount(),
            prizesReady,
            loadprize_orders(),
            firebaseStateReady,
            sponsorDataReady,
          ]);
          if (firebaseStateLoadError) throw firebaseStateLoadError;
          if (prizeOrdersLoadError) throw prizeOrdersLoadError;
          if (!prizes.length) {
            throw new Error("ไม่พบรายการรางวัลที่เปิดใช้งาน");
          }
          if (!getQueuedPlayerNames().length) {
            gameStatus = "";
            startingGame = false;
            return;
          }
          roundOrderNo = nextOrderNo + 1;
        } catch (error) {
          gameStatus = "โหลดข้อมูลรางวัลไม่สำเร็จ";
          console.error("ไม่สามารถเตรียมข้อมูลเกมได้:", error);
          startingGame = false;
          return;
        }
        startingGame = false;
        gameStatus = "";
        roundPlayerName = getCurrentPlayerName();
        st = "play";
        timeLeft = GAME_TIME;
        bx = W / 2;
        bvel = 0;
        moved = false;
        gifts = [];
        caught = null;
        roundPrize = null;
        roundResult = null;
        roundPrizeImage = null;
        roundSpecialSponsorImage = null;
        luckySpawned = false;
        banner = null;
        spawnT = 0.2;
        lastSec = 99;
        bounceT = 99;
        ptrTarget = null;
        P.length = 0;
        tone(523, 0.12, "triangle", 0.15);
        tone(659, 0.12, "triangle", 0.15, 0.1);
        tone(784, 0.2, "triangle", 0.15, 0.2);
      }

      async function finishRound() {
        if (
          st !== "open" ||
          ot <= REPLAY_AT ||
          !roundResult?.resultReady ||
          finishingRound
        ) return;

        finishingRound = true;
        queueUpdateError = false;
        try {
          await removeCurrentPlayerFromQueue();
          roundPlayerName = "";
          roundPrize = null;
          roundResult = null;
          roundOrderNo = 0;
          roundPrizeImage = null;
          roundSpecialSponsorImage = null;
          bx = W / 2;
          bvel = 0;
          ptrTarget = null;
          st = "title";
        } catch (error) {
          queueUpdateError = true;
          console.error("ไม่สามารถจบรอบและเลื่อนคิวผู้เล่นได้:", error);
        } finally {
          finishingRound = false;
        }
      }

      function spawn() {
        const key = KEYS[(Math.random() * KEYS.length) | 0];
        let x,
          n = 0;
        do {
          x = 100 + Math.random() * (W - 200);
          n++;
        } while (Math.abs(x - bx) < 280 && n < 40); // ไม่ตกลงตรงกล่อง ต้องขยับไปรับ
        const s = rnd(130, 170);
        gifts.push({
          key,
          x,
          y: -s,
          s,
          vy: rnd(300, 500),
          vx: 0,
          rot: rnd(-0.3, 0.3),
          vr: rnd(-0.6, 0.6),
          hit: false,
          lucky: false,
        });
      }
      function spawnLucky() {
        luckySpawned = true;
        gifts = gifts.filter((g) => {
          if (g.y > 0) return true;
          return false;
        });
        gifts.forEach((g) => (g.hit = true));
        const key = KEYS[(Math.random() * KEYS.length) | 0];
        gifts.push({
          key,
          x: bx,
          y: -140,
          s: 160,
          vy: 1500,
          vx: 0,
          rot: 0,
          vr: 0,
          hit: false,
          lucky: true,
        });
        banner = {
          t: 0,
          big: "หมดเวลา!",
          small: "แต่ยังได้รับรางวัลอยู่ดี 🎁",
        };
        tone(300, 0.25, "sawtooth", 0.08);
      }

      async function recordGameResult(reveal) {
        try {
          await sponsorDataReady;
          reveal.specialSponsor = await drawSpecialSponsor();
          if (reveal.specialSponsor?.image_path) {
            const sponsorImagePath = reveal.specialSponsor.image_path;
            roundSpecialSponsorImage = new Image();
            roundSpecialSponsorImage.addEventListener("error", () => {
              console.error("ไม่สามารถโหลดภาพผู้สนับสนุนได้:", sponsorImagePath);
            });
            roundSpecialSponsorImage.src = sponsorImagePath;
          }
        } catch (error) {
          reveal.saveError = true;
          console.error("ไม่สามารถสุ่มรางวัลผู้สนับสนุนได้:", error);
        }

        try {
          if (reveal.prize.product_code) {
            const stockResult = await db
              .ref(`currentStock/${reveal.prize.name}`)
              .transaction((current) => (current || 0) - 1);
            if (!stockResult.committed) {
              throw new Error("ไม่สามารถตัดสต็อกรางวัลได้");
            }
          }

          const spinsResult = await db
            .ref("totalSpins")
            .transaction((count) => (Number(count) || 0) + 1);
          if (!spinsResult.committed) {
            throw new Error("ไม่สามารถบันทึกจำนวนรอบได้");
          }
          dbTotalSpins =
            Number(spinsResult.snapshot.val()) ||
            (Number(dbTotalSpins) || 0) + 1;
        } catch (error) {
          reveal.saveError = true;
          console.error("ไม่สามารถอัปเดตสต็อกหรือจำนวนรอบใน Firebase ได้:", error);
        }

        try {
          const now = new Date();
          const timestamp = now.toLocaleString("th-TH", {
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
              orderNo: reveal.orderNo,
              playerName: reveal.playerName,
              prize: reveal.prize.name,
              specialPrize: reveal.specialSponsor?.sponsor_name || "-",
              datetime: timestamp,
            }),
          });
          const result = await response.json();
          if (!response.ok || !result.success) {
            throw new Error(
              result.message || `บันทึกประวัติไม่สำเร็จ (${response.status})`,
            );
          }
        } catch (error) {
          reveal.saveError = true;
          console.error("เกิดข้อผิดพลาดในการบันทึกประวัติการเล่น:", error);
        } finally {
          reveal.resultReady = true;
        }
      }

      function doCatch(g) {
        caught = {
          key: g.key,
          x0: g.x,
          y0: g.y,
          r0: g.rot,
          s: g.s,
          x: g.x,
          y: g.y,
          rot: g.rot,
        };
        gifts = gifts.filter((o) => o !== g);
        prizeKey = g.key;
        roundPrize = getOrderedPrizeForTurn(roundOrderNo);
        roundPrizeImage = null;
        const prizeImagePath = roundPrize.image;
        if (prizeImagePath) {
          roundPrizeImage = new Image();
          roundPrizeImage.addEventListener("error", () => {
            console.error("ไม่สามารถโหลดภาพรางวัลได้:", prizeImagePath);
          });
          roundPrizeImage.src = prizeImagePath;
        }
        roundResult = {
          orderNo: roundOrderNo,
          playerName: roundPlayerName || getCurrentPlayerName(),
          prize: roundPrize,
          resultReady: false,
          saveError: false,
          specialSponsor: null,
        };
        recordGameResult(roundResult).catch((error) => {
          roundResult.saveError = true;
          roundResult.resultReady = true;
          console.error("ไม่สามารถบันทึกผลเกมได้:", error);
        });
        st = "catch";
        ct = 0;
        bounceT = 0;
        const g2 = GIFTS[g.key];
        const cols = [g2.base[0], g2.base[1], g2.rib, g2.glow, "#ffffff"];
        burst(bx, RIM, 60, g.key === "rainbow" ? FEST : cols, { sp: 800 });
        tone(659, 0.12, "triangle", 0.16);
        tone(880, 0.12, "triangle", 0.16, 0.09);
        tone(1175, 0.25, "triangle", 0.16, 0.18);
        banner = {
          t: 0,
          big: "ได้แล้ว!",
          small: `กล่องสี${g2.th} 🎉`,
          color: glowOf(g.key),
        };
      }

      /* ---------- อัปเดต ---------- */
      function update(dt) {
        T += dt;
        for (const f of snow) {
          f.y += f.v * dt;
          if (f.y > H + 10) {
            f.y = -10;
            f.x = Math.random() * W;
          }
        }
        updateParticles(dt);
        bounceT += dt;
        if (banner) banner.t += dt;

        if (st === "title" || st === "play") {
          // เลื่อนกล่องรับได้ทั้งหน้าแรกและระหว่างเล่น
          const dir =
            (keys.ArrowRight || keys.d || keys.D ? 1 : 0) -
            (keys.ArrowLeft || keys.a || keys.A ? 1 : 0);
          const prev = bx;
          if (ptrTarget != null) {
            bx += clamp(ptrTarget - bx, -2400 * dt, 2400 * dt);
          } else {
            bvel = lerp(bvel, dir * 1150, 1 - Math.exp(-14 * dt));
            bx += bvel * dt;
          }
          bx = clamp(bx, BW / 2 + 20, W - BW / 2 - 20);
          if (Math.abs(bx - prev) > 0.5) moved = true;
        }

        if (st === "play") {
          timeLeft -= dt;
          const sec = Math.ceil(Math.max(0, timeLeft));
          if (sec !== lastSec) {
            if (sec <= 3 && sec > 0) tone(700, 0.12, "square", 0.07);
            lastSec = sec;
          }

          if (timeLeft > 0) {
            spawnT -= dt;
            if (spawnT <= 0) {
              spawn();
              spawnT = rnd(0.4, 0.62);
            }
          } else if (!luckySpawned) {
            timeLeft = 0;
            spawnLucky();
          }
        }

        if (st === "play" || st === "catch") {
          for (let i = gifts.length - 1; i >= 0; i--) {
            const g = gifts[i];
            if (g.lucky) g.x = lerp(g.x, bx, 1 - Math.exp(-20 * dt));
            else g.vy += 260 * dt;
            g.y += g.vy * dt;
            g.x += g.vx * dt;
            g.rot += g.vr * dt;
            if (st === "play" && !g.hit && g.y + g.s / 2 >= RIM) {
              const dx = g.x - bx;
              if (g.lucky || Math.abs(dx) <= BW / 2 - 45) {
                doCatch(g);
                break;
              }
              g.hit = true;
              if (Math.abs(dx) < BW / 2 + g.s / 2) {
                // ชนขอบกล่อง กระเด็นออก
                const sg = dx >= 0 ? 1 : -1;
                g.vy = -420;
                g.vx = sg * 360;
                g.vr = sg * 4;
                burst(g.x, RIM, 8, ["#fff", "#ffd24a"], { sp: 300, life: 0.6 });
                tone(180, 0.08, "square", 0.05);
              }
            }
            if (g.y > H + 300 || g.x < -300 || g.x > W + 300)
              gifts.splice(i, 1);
          }
        }

        if (st === "catch") {
          ct += dt;
          const p = clamp(ct / 0.5, 0, 1),
            e = easeInQuad(p);
          caught.x = lerp(caught.x0, bx, easeOutCubic(p));
          caught.y = lerp(caught.y0, RIM + caught.s / 2 + 30, e);
          caught.rot = lerp(caught.r0, 0, p);
          if (ct > 1.0) {
            st = "wipe";
            wt = 0;
            ot = 0;
            popped = false;
            tickT = 0;
            tone(400, 0.5, "sine", 0.08);
            tone(600, 0.5, "sine", 0.08, 0.15);
          }
        }
        if (st === "wipe") {
          wt += dt / 1.3;
          if (wt >= 1) {
            st = "open";
            ot = 0;
          }
        }
        if (st === "open") {
          ot += dt;
          const p = clamp((ot - 0.9) / 3.7, 0, 1);
          if (false) {
            tickT -= dt;
            if (tickT <= 0) {
              tone(250 + p * 600, 0.06, "square", 0.05);
              tickT = 0.5 - 0.36 * p;
              burst(
                W / 2 + rnd(-200, 200),
                990 + rnd(-200, 100),
                4,
                [glowOf(prizeKey), "#fff"],
                { sp: 200, g: -100, life: 0.7 },
              );
            }
          }
          if (!popped && ot >= POP) {
            popped = true;
            burst(W / 2, 900, 160, FEST, { sp: 1300, life: 2.2 });
            [523, 659, 784, 1047].forEach((f, i) =>
              tone(f, 0.6, "triangle", 0.14, i * 0.06),
            );
            tone(130, 0.5, "sine", 0.3);
          }
          if (popped && Math.random() < 0.6) {
            P.push({
              x: Math.random() * W,
              y: -20,
              vx: rnd(-60, 60),
              vy: rnd(200, 450),
              g: 60,
              life: 6,
              s: rnd(12, 24),
              col: FEST[(Math.random() * FEST.length) | 0],
              rot: Math.random() * 6,
              vr: rnd(-6, 6),
              circ: Math.random() < 0.25,
            });
          }
        }
      }

      /* ---------- วาดฉาก: เล่นเกม ---------- */
      function drawTimer() {
        const cx = W / 2,
          cy = 190,
          r = 110,
          frac = clamp(timeLeft / GAME_TIME, 0, 1);
        const urgent = timeLeft <= 5 && st === "play";
        const col = urgent ? "#ff4d6d" : "#ffd24a";
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0,.45)";
        ctx.fill();
        ctx.lineWidth = 18;
        ctx.strokeStyle = "rgba(255,255,255,.15)";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineCap = "round";
        ctx.shadowColor = col;
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.restore();
        const pulse = urgent ? 1 + 0.08 * Math.sin(T * 14) : 1;
        txt(String(Math.ceil(timeLeft)), cx, cy - 6, 120 * pulse, "#fff", {
          w: 800,
          shadow: col,
          blur: 18,
        });
        txt("วินาที", cx, cy + 74, 30, "rgba(255,255,255,.8)", { w: 500 });
      }
      function drawBanner() {
        if (!banner) return;
        const a =
          clamp(banner.t / 0.2, 0, 1) * clamp((2.2 - banner.t) / 0.4, 0, 1);
        if (a <= 0) return;
        const sc = easeOutBack(banner.t / 0.35);
        ctx.save();
        ctx.translate(W / 2, 990);
        ctx.scale(sc, sc);
        ctx.globalAlpha = a;
        txt(banner.big, 0, 0, 150, banner.color || "#ffd24a", {
          w: 800,
          stroke: "#2a0b4a",
          sw: 16,
          shadow: "rgba(0,0,0,.5)",
        });
        txt(banner.small, 0, 120, 62, "#fff", { stroke: "#2a0b4a", sw: 10 });
        ctx.restore();
      }
      function drawPlayScene() {
        drawPlayBg();
        drawTimer();
        basketBack();
        for (const g of gifts) drawGift(ctx, g.x, g.y, g.s, g.key, g.rot);
        if (caught)
          drawGift(ctx, caught.x, caught.y, caught.s, caught.key, caught.rot);
        basketFront();
        drawParticles();
        drawBanner();
      }

      /* ---------- วาดฉาก: หน้าแรก ---------- */
      function drawTitle() {
        ctx.save();
        if (titleBackgroundImage.complete && titleBackgroundImage.naturalWidth) {
          ctx.drawImage(titleBackgroundImage, 0, 0, W, H);
        } else {
          ctx.fillStyle = "#09072a";
          ctx.fillRect(0, 0, W, H);
        }
        ctx.restore();
        drawSnow();
      
        const queuedPlayers = getQueuedPlayerNames();
        const queuedName = `เชิญคุณ ${formatDisplayName(getCurrentPlayerName())}`;
        const queuedNameY = 400;
        if (queuedPlayers.length) {
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,.65)";
          ctx.shadowBlur = 24;
          ctx.shadowOffsetY = 10;
          rr(ctx, 150, queuedNameY - 74, 780, 148, 34);
          ctx.fillStyle = "rgba(10,6,40,.78)";
          ctx.fill();
          ctx.shadowColor = "transparent";
          ctx.lineWidth = 4;
          ctx.strokeStyle = "rgba(255,210,74,.75)";
          ctx.stroke();
          ctx.restore();
          txt(queuedName, W / 2, queuedNameY, 62, "#fff", {
            w: 700,
            stroke: "#3b0f5c",
            sw: 10,
            shadow: "rgba(0,0,0,.75)",
            blur: 12,
          });
        }
        if (startingGame || gameStatus || !queuedPlayers.length) {
          txt(
            gameStatus || (!queuedPlayers.length ? "" : ""),
            W / 2,
            846,
            32,
            "#fff",
            { w: 500, alpha: 0.9 },
          );
        }
      }

      /* ---------- วาดฉาก: เปิดกล่อง ---------- */
      function drawOpen() {
        const key = prizeKey,
          g = GIFTS[key],
          glow = glowOf(key),
          P_ = roundPrize || GIFTS[key].prize;
        const SB = 440;
        const rt = popped ? ot - POP : -1; // เวลาตั้งแต่เปิดกล่อง
        const p = clamp((ot - 0.9) / 3.7, 0, 1); // ความตึงเครียด 0..1

        // พื้นหลัง
        if (resultBackgroundImage.complete && resultBackgroundImage.naturalWidth) {
          ctx.drawImage(resultBackgroundImage, 0, 0, W, H);
        } else {
          ctx.fillStyle = "#09072a";
          ctx.fillRect(0, 0, W, H);
        }

        // แสงสปอตไลต์จากด้านบน
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const sp = ctx.createLinearGradient(0, 0, 0, 1500);
        sp.addColorStop(0, "rgba(255,255,255,.22)");
        sp.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = sp;
        ctx.beginPath();
        ctx.moveTo(W / 2 - 80, 0);
        ctx.lineTo(W / 2 + 80, 0);
        ctx.lineTo(W / 2 + 480, 1500);
        ctx.lineTo(W / 2 - 480, 1500);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // รัศมีและรังสีหลังเปิดกล่อง
        const cx = W / 2,
          cyPrize =
            rt >= 0 ? lerp(900, 640, easeOutCubic((rt - 0.1) / 1.0)) : 990;
        if (rt >= 0) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.translate(cx, cyPrize);
          ctx.globalAlpha = clamp(rt / 0.6, 0, 1) * 0.3;
          ctx.fillStyle = glow;
          for (let i = 0; i < 14; i++) {
            const a = (i * Math.PI * 2) / 14 + ot * 0.3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a - 0.07) * 1700, Math.sin(a - 0.07) * 1700);
            ctx.lineTo(Math.cos(a + 0.07) * 1700, Math.sin(a + 0.07) * 1700);
            ctx.fill();
          }
          ctx.restore();
        }
        // ออร่า
        const auraR =
          rt >= 0
            ? 380 + Math.sin(ot * 4) * 20
            : 200 + p * 260 + Math.sin(ot * (6 + p * 10)) * 20 * p;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const ag = ctx.createRadialGradient(cx, cyPrize, 0, cx, cyPrize, auraR);
        ag.addColorStop(0, glow);
        ag.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = rt >= 0 ? 0.55 : 0.15 + p * 0.5;
        ctx.fillStyle = ag;
        ctx.fillRect(cx - auraR, cyPrize - auraR, auraR * 2, auraR * 2);
        ctx.restore();

        // กล่อง
        let boxY = 990,
          boxScale = 1,
          shx = 0,
          shr = 0,
          gap = 0;
        if (rt < 0) {
          const amp = 4 + p * p * 36;
          shx = Math.sin(ot * (34 + p * 40)) * amp;
          shr = Math.sin(ot * (26 + p * 36)) * (0.02 + 0.07 * p);
          boxScale = 1 + 0.03 * Math.sin(ot * 8 * (1 + p)) * (1 + p);
          gap = 2 + p * 16 * Math.abs(Math.sin(ot * 10 * (1 + p)));
        } else {
          boxY = lerp(990, 1500, easeInOut((rt - 0.3) / 0.9));
        }
        if (rt < 0.12) {
          ctx.save();
          ctx.translate(cx + shx, boxY);
          ctx.rotate(shr);
          ctx.scale(boxScale, boxScale);
          const boxAlpha = rt >= 0 ? 1 - clamp(rt / 0.12, 0, 1) : 1;
          ctx.globalAlpha *= boxAlpha;
          ctx.shadowColor = "rgba(0,0,0,.5)";
          ctx.shadowBlur = 40;
          ctx.shadowOffsetY = 20;
          drawBody(ctx, SB, key);
          ctx.shadowColor = "transparent";
        // แสงลอดตรงรอยฝา
        const seamGap = rt >= 0 ? 30 : gap;
        if (ot > POP) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const sy = -SB * 0.28;
          const lh = 10 + p * 40 + (rt >= 0 ? 40 : 0);
          const lg = ctx.createLinearGradient(0, sy - lh, 0, sy + lh / 2);
          lg.addColorStop(0, "rgba(0,0,0,0)");
          lg.addColorStop(0.6, glow);
          lg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = lg;
          ctx.fillRect(-SB * 0.5, sy - lh, SB, lh * 1.5);
          ctx.globalAlpha *= 0.5 * clamp(p * 1.4, 0, 1) + (rt >= 0 ? 0.3 : 0);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.moveTo(-SB * 0.46, sy);
          ctx.lineTo(SB * 0.46, sy);
          ctx.lineTo(SB * (0.9 + p), sy - 900);
          ctx.lineTo(-SB * (0.9 + p), sy - 900);
          ctx.closePath();
          const bg2 = ctx.createLinearGradient(0, sy, 0, sy - 900);
          bg2.addColorStop(0, glow);
          bg2.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = bg2;
          ctx.fill();
          ctx.restore();
        }
        // ฝา
        if (rt < 0) {
          ctx.save();
          ctx.translate(0, -seamGap);
          drawLid(ctx, SB, key);
          ctx.restore();
          } else if (rt < 1.6) {
            ctx.save();
            ctx.globalAlpha *= clamp(1.6 - rt, 0, 1);
            ctx.translate(260 * rt, -1100 * rt + 2200 * rt * rt - 30);
            ctx.rotate(rt * 5);
            drawLid(ctx, SB, key);
            ctx.restore();
          }
          ctx.restore();
        }

        // แสงขาวตอนเปิดกล่อง
        if (rt >= 0.12 && rt < 0.55) {
          const flashIn = clamp((rt - 0.12) / 0.12, 0, 1);
          const flashOut = 1 - clamp((rt - 0.24) / 0.31, 0, 1);
          const flashAlpha = flashIn * flashOut;

          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const flash = ctx.createRadialGradient(
            cx,
            cyPrize,
            0,
            cx,
            cyPrize,
            760,
          );
          flash.addColorStop(0, `rgba(255,255,255,${0.95 * flashAlpha})`);
          flash.addColorStop(0.35, `rgba(255,255,255,${0.68 * flashAlpha})`);
          flash.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = flash;
          ctx.fillRect(cx - 760, cyPrize - 760, 1520, 1520);

          if (rt < 0.28) {
            ctx.fillStyle = `rgba(255,255,255,${0.72 * flashOut * (1 - rt / 0.28)})`;
            ctx.fillRect(0, 0, W, H);
          }
          ctx.restore();
        }

        // ของรางวัล
        if (rt >= 0.22) {
          const k = easeOutBack((rt - 0.22) / 0.9);
          const bobY = rt > 1 ? Math.sin(ot * 3) * 12 : 0;
          ctx.save();
          ctx.translate(cx, cyPrize + bobY);
          ctx.scale(0.15 + 0.85 * k, 0.15 + 0.85 * k);
          ctx.rotate(Math.sin(ot * 2) * 0.06);
          ctx.shadowColor = glow;
          ctx.shadowBlur = 60;
          if (roundPrizeImage?.complete && roundPrizeImage.naturalWidth > 0) {
            const imageScale = Math.min(
            500 / roundPrizeImage.naturalWidth,
            500 / roundPrizeImage.naturalHeight,
            );
            const imageWidth = roundPrizeImage.naturalWidth * imageScale;
            const imageHeight = roundPrizeImage.naturalHeight * imageScale;
            ctx.drawImage(
              roundPrizeImage,
              -imageWidth / 2,
              -imageHeight / 2,
              imageWidth,
              imageHeight,
            );
          } else {
            ctx.font = `330px ${EMOJI}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(GIFTS[key].prize.icon, 0, 0);
          }
          ctx.restore();
        }

        drawParticles();

        // ข้อความ
        if (rt < 0) {
          const dots = ".".repeat(1 + (((ot * 2.5) | 0) % 3));
          txt("กำลังเปิดกล่อง" + dots, W / 2, 250, 90, "#fff", {
            w: 800,
            shadow: glow,
            blur: 25,
          });
          txt(`กล่องสี${g.th}`, W / 2, 360, 70, glow, {
            w: 700,
            shadow: "#000",
            blur: 10,
          });
          if (ot > 0.9) {
            const sc = 1 + 0.08 * Math.sin(ot * (8 + p * 14));
            txt(
              p < 0.7 ? "ลุ้นนน…" : "ใกล้แล้ว!!!",
              W / 2,
              1640,
              100 * sc * (1 + p * 0.25),
              "#ffe9a6",
              { w: 800, stroke: "rgba(60,10,90,.8)", sw: 12 },
            );
            ctx.fillStyle = "rgba(255,255,255,.15)";
            rr(ctx, W / 2 - 300, 1760, 600, 26, 13);
            ctx.fill();
            ctx.fillStyle = glow;
            rr(ctx, W / 2 - 300, 1760, Math.max(26, 600 * p), 26, 13);
            ctx.fill();
          }
        } else {
          const ta = clamp((rt - 0.9) / 0.5, 0, 1);
          if (ta > 0) {
            const winnerText = `🎉 ยินดีด้วยคุณ ${formatDisplayName(roundPlayerName || getCurrentPlayerName())}! ได้รับรางวัล 🎉`;
            ctx.save();
            ctx.font = `700 62px ${FONT}`;
            const winnerSize = Math.min(
              62,
              (940 * 62) / ctx.measureText(winnerText).width,
            );
            ctx.restore();
            txt(winnerText, W / 2, 300, winnerSize, "#ffe9a6", {
              w: 700,
              alpha: ta,
              shadow: "rgba(0,0,0,.6)",
            });
            ctx.save();
            ctx.globalAlpha = ta;
            ctx.translate(W / 2, 1075);
            const ts = 0.85 + 0.15 * easeOutBack((rt - 0.9) / 0.5);
            ctx.scale(ts, ts);
            txt(P_.name, 0, 0, 92, "#ffffff", {
              w: 800,
              stroke: "#2a0b4a",
              sw: 16,
              shadow: glow,
              blur: 30,
            });
            ctx.restore();
            if (roundResult?.specialSponsor?.sponsor_name) {
              txt(
                `รับเพิ่มรางวัลพิเศษ ${roundResult.specialSponsor.sponsor_name}`,
                W / 2,
                1210,
                36,
                "#fff",
                {
                  w: 800,
                  alpha: ta,
                  stroke: "rgba(0,0,0,.85)",
                  sw: 6,
                  shadow: "rgba(0,0,0,.8)",
                  blur: 10,
                },
              );
              if (
                roundSpecialSponsorImage?.complete &&
                roundSpecialSponsorImage.naturalWidth > 0
              ) {
                const imageScale = Math.min(
                  400 / roundSpecialSponsorImage.naturalWidth,
                  400 / roundSpecialSponsorImage.naturalHeight,
                );
                const imageWidth =
                  roundSpecialSponsorImage.naturalWidth * imageScale;
                const imageHeight =
                  roundSpecialSponsorImage.naturalHeight * imageScale;
                const imageX = W / 2 - imageWidth / 2;
                const imageY = 1460 - imageHeight / 2;
                ctx.save();
                ctx.globalAlpha = ta;
                ctx.beginPath();
                rr(
                  ctx,
                  imageX,
                  imageY,
                  imageWidth,
                  imageHeight,
                  Math.min(24, imageWidth / 2, imageHeight / 2),
                );
                ctx.clip();
                ctx.drawImage(
                  roundSpecialSponsorImage,
                  imageX,
                  imageY,
                  imageWidth,
                  imageHeight,
                );
                ctx.restore();
              }
            }
            if (roundResult?.saveError) {
              txt("บันทึกผลบางส่วนไม่สำเร็จ", W / 2, 1500, 32, "#ffb9a8", {
                w: 700,
                alpha: ta,
              });
            }
            if (queueUpdateError) {
              txt(
                "อัปเดตคิวไม่สำเร็จ กด Enter เพื่อลองใหม่",
                W / 2,
                1580,
                36,
                "#ffb9a8",
                { w: 700, alpha: ta },
              );
            } else if (finishingRound) {
              txt("กำลังแสดงผู้เล่นคนถัดไป...", W / 2, 1580, 36, "#fff", {
                w: 500,
                alpha: ta,
              });
            } else if (ot > REPLAY_AT) {
              const status = roundResult?.resultReady
                ? ""
                : "กำลังบันทึกผลการเล่น...";
              txt(status, W / 2, 1580, 36, "#fff", {
                w: 700,
                alpha: ta,
              });
            }
          }
        }

      }

      /* ---------- วาดรวม ---------- */
      function render() {
        if (st === "title") {
          drawTitle();
          basketBack();
          basketFront();
          drawParticles();
        } else if (st === "play" || st === "catch") drawPlayScene();
        else if (st === "wipe") {
          drawPlayScene();
          const e = easeInOut(wt),
            r = e * 2400,
            cxw = bx,
            cyw = RIM + 60;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cxw, cyw, Math.max(1, r), 0, Math.PI * 2);
          ctx.clip();
          drawOpen();
          ctx.restore();
          const col = glowOf(prizeKey);
          ctx.save();
          ctx.lineWidth = 28;
          ctx.strokeStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 50;
          ctx.beginPath();
          ctx.arc(cxw, cyw, Math.max(1, r), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else drawOpen();
      }

      /* ---------- วนเฟรม ---------- */
      let last = performance.now();
      function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        update(dt);
        render();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);

      /* ---------- ควบคุม ---------- */
      addEventListener("keydown", (e) => {
        if (
          [
            "ArrowLeft",
            "ArrowRight",
            "ArrowUp",
            "ArrowDown",
            " ",
            "Enter",
          ].includes(e.key)
        )
          e.preventDefault();
        if (e.key === "Enter" || e.key === " ") {
          if (e.repeat) return;
          if (st === "title") startGame();
          else if (st === "open" && ot > REPLAY_AT) finishRound();
          return;
        }
        if (e.key === "m" || e.key === "M") {
          muted = !muted;
          return;
        }
        keys[e.key] = true;
      });
      addEventListener("keyup", (e) => {
        keys[e.key] = false;
      });
      addEventListener("blur", () => {
        for (const k in keys) keys[k] = false;
      });

      // สัมผัส/เมาส์: แตะเพื่อเริ่ม (แทน Enter), ลากเพื่อเลื่อนกล่อง
      function toGameX(e) {
        const r = cv.getBoundingClientRect();
        return ((e.clientX - r.left) / r.width) * W;
      }
      cv.addEventListener("pointerdown", (e) => {
        cv.focus();
        if (st === "title") {
          startGame();
          return;
        }
        if (st === "open" && ot > REPLAY_AT) {
          finishRound();
          return;
        }
        if (st === "play") {
          ptrTarget = toGameX(e);
          try {
            cv.setPointerCapture(e.pointerId);
          } catch (_) {}
        }
      });
      cv.addEventListener("pointermove", (e) => {
        if (ptrTarget != null && st === "play") ptrTarget = toGameX(e);
      });
      const endPtr = () => {
        ptrTarget = null;
      };
      cv.addEventListener("pointerup", endPtr);
      cv.addEventListener("pointercancel", endPtr);
    })();