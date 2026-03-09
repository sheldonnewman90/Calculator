import { useState, useEffect, useRef, useCallback } from "react";
import * as math from "mathjs";

const GlobalStyle = () => (
  <style>{`
    @import url('https://fonts.googleapis.com/css2?family=Orbitron:wght@400;700;900&family=Share+Tech+Mono&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #root { width: 100%; height: 100%; overflow: hidden; background: #0a0a0f; }

    .calc-btn {
      transition: transform 0.07s ease, filter 0.07s ease;
      -webkit-tap-highlight-color: transparent;
    }
    .calc-btn:active {
      transform: translateY(4px) !important;
      filter: brightness(1.2);
    }

    @keyframes mic-pulse {
      0%, 100% { box-shadow: 0 5px 0 #07030f, 0 0 18px rgba(232,121,249,0.3), inset 0 1px 0 rgba(232,121,249,0.15); }
      50%       { box-shadow: 0 5px 0 #07030f, 0 0 40px rgba(232,121,249,0.8), 0 0 80px rgba(232,121,249,0.3), inset 0 1px 0 rgba(232,121,249,0.2); }
    }
    .mic-listening { animation: mic-pulse 0.9s ease-in-out infinite !important; }

    @keyframes display-blink { 50% { opacity: 0.4; } }
    .cursor-blink { animation: display-blink 1s step-end infinite; }

    @keyframes status-fade { 0% { opacity:0; transform:translateY(-6px); } 10%,80% { opacity:1; transform:translateY(0); } 100% { opacity:0; } }
    .status-toast { animation: status-fade 3s ease forwards; }

    .scrollable-display::-webkit-scrollbar { display: none; }
  `}</style>
);

// ─── Colour tokens ──────────────────────────────────────────────────────────
const C = {
  bg:      "#0a0a0f",
  dispBg:  "#080810",
  num:     { bg: "linear-gradient(155deg,#1e1e30 0%,#16162a 55%,#101020 100%)", color: "#d4eaff", shadow: "#05050e" },
  op:      { bg: "linear-gradient(155deg,#18284a 0%,#0e1c3a 55%,#0a1530 100%)", color: "#4fc3f7", shadow: "#05091a" },
  fn:      { bg: "linear-gradient(155deg,#1a1a30 0%,#131326 55%,#0e0e1e 100%)", color: "#a78bfa", shadow: "#060618" },
  eq:      { bg: "linear-gradient(155deg,#0a3a70 0%,#062c58 55%,#041e3e 100%)", color: "#7dd3fc", shadow: "#020c1e" },
  mic:     { bg: "linear-gradient(155deg,#1e0a30 0%,#150620 55%,#0e0418 100%)", color: "#e879f9", shadow: "#070310" },
  togBg:   "rgba(79,195,247,0.06)",
  togBrd:  "rgba(79,195,247,0.15)",
};

// ─── Button component ───────────────────────────────────────────────────────
function Btn({ label, type = "fn", onClick, style = {}, small = false, children }) {
  const t = C[type] || C.fn;
  const sz = small ? 10 : 13;
  return (
    <button
      className="calc-btn"
      onClick={onClick}
      style={{
        background:   t.bg,
        color:        t.color,
        border:       `1px solid rgba(255,255,255,0.05)`,
        borderRadius: small ? "8px" : "13px",
        cursor:       "pointer",
        fontFamily:   type === "num" || type === "eq" ? "'Orbitron', monospace" : "'Share Tech Mono', monospace",
        fontWeight:   type === "num" || type === "eq" ? 700 : 400,
        fontSize:     `${sz}px`,
        outline:      "none",
        display:      "flex",
        alignItems:   "center",
        justifyContent: "center",
        boxShadow:    `0 ${small ? 4 : 6}px 0 ${t.shadow}, 0 ${small ? 6 : 10}px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.07), inset 0 -1px 0 rgba(0,0,0,0.3)`,
        userSelect:   "none",
        WebkitUserSelect: "none",
        ...style,
      }}
    >
      {children || label}
    </button>
  );
}

// ─── Factorial helper ────────────────────────────────────────────────────────
function factorial(n) {
  if (!Number.isInteger(n) || n < 0) return NaN;
  if (n === 0 || n === 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function fmt(n) {
  if (n === null || n === undefined || isNaN(n)) return "Error";
  if (!isFinite(n)) return n > 0 ? "∞" : "-∞";
  if (Math.abs(n) >= 1e12 || (Math.abs(n) < 1e-9 && n !== 0))
    return parseFloat(n.toPrecision(8)).toExponential(4);
  return parseFloat(n.toPrecision(12)).toString();
}

// ─── Speech parser ───────────────────────────────────────────────────────────
function parseSpeech(text, isRad) {
  try {
    let e = text.toLowerCase()
      .replace(/what('?s| is)|calculate|please|equals?/gi, "")
      .replace(/\bplus\b/g, "+")
      .replace(/\bminus\b|\btake away\b/g, "-")
      .replace(/\btimes\b|\bmultiplied by\b|\binto\b/g, "*")
      .replace(/\bdivided by\b|\bover\b/g, "/")
      .replace(/\bto the power of\b|\bto the power\b|\braise to\b/g, "^")
      .replace(/\bsquared\b/g, "^2")
      .replace(/\bcubed\b/g, "^3")
      .replace(/\bsquare root of\b|\broot of\b|\bsqrt of\b/g, "sqrt(")
      .replace(/\bsine of\b|\bsin of\b/g, "sin(")
      .replace(/\bcosine of\b|\bcos of\b/g, "cos(")
      .replace(/\btangent of\b|\btan of\b/g, "tan(")
      .replace(/\bnatural log of\b|\bln of\b/g, "log(")
      .replace(/\blog of\b|\blogarithm of\b/g, "log10(")
      .replace(/\bpi\b/g, "pi")
      .replace(/\beuler/g, "e")
      .replace(/\bone\b/g,"1").replace(/\btwo\b/g,"2").replace(/\bthree\b/g,"3")
      .replace(/\bfour\b/g,"4").replace(/\bfive\b/g,"5").replace(/\bsix\b/g,"6")
      .replace(/\bseven\b/g,"7").replace(/\beight\b/g,"8").replace(/\bnine\b/g,"9")
      .replace(/\bzero\b/g,"0").replace(/\bten\b/g,"10").replace(/\beleven\b/g,"11")
      .replace(/\btwelve\b/g,"12").replace(/\btwenty\b/g,"20").replace(/\bthirty\b/g,"30")
      .replace(/\bhundred\b/g,"*100").replace(/\bthousand\b/g,"*1000")
      .replace(/\bpercent\b/g,"/100")
      .trim();

    // Auto-close open brackets from sqrt(, sin(, etc.
    const opens = (e.match(/\(/g) || []).length;
    const closes = (e.match(/\)/g) || []).length;
    e += ")".repeat(Math.max(0, opens - closes));

    if (!isRad) {
      e = e.replace(/\bsin\(/g, "sin(pi/180*")
           .replace(/\bcos\(/g, "cos(pi/180*")
           .replace(/\btan\(/g, "tan(pi/180*");
    }

    const result = math.evaluate(e);
    if (typeof result === "number" && isFinite(result)) return { value: result, expr: e };
    return null;
  } catch {
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Main component
// ═══════════════════════════════════════════════════════════════════════════════
export default function Calculator() {
  // ── Layout ──
  const [isLandscape, setIsLandscape] = useState(() => window.innerWidth > window.innerHeight);

  useEffect(() => {
    const h = () => setIsLandscape(window.innerWidth > window.innerHeight);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);

  // ── Calc state ──
  const [display,       setDisplay]       = useState("0");
  const [history,       setHistory]       = useState("");
  const [pendingVal,    setPendingVal]    = useState(null);
  const [pendingOp,     setPendingOp]     = useState(null);
  const [memory,        setMemory]        = useState(0);
  const [ans,           setAns]           = useState(0);
  const [isRad,         setIsRad]         = useState(true);
  const [freshResult,   setFreshResult]   = useState(false);
  const [xpowMode,      setXpowMode]      = useState(false); // for xʸ

  // ── Mic state ──
  const [isListening,   setIsListening]   = useState(false);
  const [micStatus,     setMicStatus]     = useState("");
  const recognitionRef  = useRef(null);
  const statusTimer     = useRef(null);

  const showStatus = (msg) => {
    setMicStatus(msg);
    clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setMicStatus(""), 3500);
  };

  // ─── Digit press ──────────────────────────────────────────────────
  const pressDigit = (d) => {
    if (freshResult) {
      setDisplay(d); setHistory(""); setFreshResult(false);
    } else {
      setDisplay(p => p === "0" ? d : p.length < 16 ? p + d : p);
    }
  };

  const pressDot = () => {
    if (freshResult) { setDisplay("0."); setFreshResult(false); return; }
    if (!display.includes(".")) setDisplay(p => p + ".");
  };

  // ─── Operator press ───────────────────────────────────────────────
  const pressOp = (op) => {
    const val = parseFloat(display);
    if (pendingOp && !freshResult) {
      const res = applyOp(pendingVal, val, pendingOp);
      setHistory(`${pendingVal} ${pendingOp} ${val}`);
      setDisplay(fmt(res));
      setPendingVal(res);
    } else {
      setPendingVal(val);
    }
    setPendingOp(op);
    setFreshResult(true);
    setXpowMode(false);
  };

  const applyOp = (a, b, op) => {
    switch (op) {
      case "+": return a + b;
      case "−": return a - b;
      case "×": return a * b;
      case "÷": return b !== 0 ? a / b : NaN;
      case "^": return Math.pow(a, b);
      default:  return b;
    }
  };

  const pressEquals = () => {
    if (!pendingOp) return;
    const val = parseFloat(display);
    const res = applyOp(pendingVal, val, pendingOp);
    setHistory(`${pendingVal} ${pendingOp} ${val} =`);
    const r = fmt(res);
    setDisplay(r);
    setAns(isNaN(res) ? ans : res);
    setPendingOp(null); setPendingVal(null);
    setFreshResult(true); setXpowMode(false);
  };

  const pressAC = () => {
    setDisplay("0"); setHistory(""); setPendingOp(null);
    setPendingVal(null); setFreshResult(false); setXpowMode(false);
  };

  const pressBack = () => {
    if (freshResult) { pressAC(); return; }
    setDisplay(p => p.length > 1 ? p.slice(0, -1) : "0");
  };

  const pressSign  = () => { const n = parseFloat(display); if (!isNaN(n)) setDisplay(fmt(-n)); };
  const pressPercent = () => { const n = parseFloat(display); if (!isNaN(n)) setDisplay(fmt(n / 100)); };

  // ─── Scientific ───────────────────────────────────────────────────
  const pressSci = (fn) => {
    const n = parseFloat(display);
    const deg2rad = (d) => d * Math.PI / 180;
    const rad2deg = (r) => r * 180 / Math.PI;
    let res;
    switch (fn) {
      case "sin":   res = Math.sin(isRad ? n : deg2rad(n)); break;
      case "cos":   res = Math.cos(isRad ? n : deg2rad(n)); break;
      case "tan":   res = Math.tan(isRad ? n : deg2rad(n)); break;
      case "sin⁻¹": res = isRad ? Math.asin(n) : rad2deg(Math.asin(n)); break;
      case "cos⁻¹": res = isRad ? Math.acos(n) : rad2deg(Math.acos(n)); break;
      case "tan⁻¹": res = isRad ? Math.atan(n) : rad2deg(Math.atan(n)); break;
      case "ln":    res = Math.log(n); break;
      case "log":   res = Math.log10(n); break;
      case "eˣ":    res = Math.exp(n); break;
      case "10ˣ":   res = Math.pow(10, n); break;
      case "√":     res = Math.sqrt(n); break;
      case "x²":    res = n * n; break;
      case "xʸ":
        setPendingVal(n); setPendingOp("^");
        setFreshResult(true); setXpowMode(true);
        setHistory(`${n} ^`);
        return;
      case "n!":    res = factorial(n); break;
      case "|x|":   res = Math.abs(n); break;
      case "π":     setDisplay(fmt(Math.PI)); setFreshResult(false); return;
      case "e":     setDisplay(fmt(Math.E));  setFreshResult(false); return;
      case "ANS":   setDisplay(fmt(ans));     setFreshResult(false); return;
      case "EXP":   setDisplay(p => p + "e"); return;
      case "M+":    setMemory(m => m + n); return;
      case "MR":    setDisplay(fmt(memory)); setFreshResult(false); return;
      case "MC":    setMemory(0); return;
      case "RAD":   setIsRad(true); return;
      case "DEG":   setIsRad(false); return;
      default: return;
    }
    const r = fmt(res);
    setHistory(`${fn}(${n}) =`);
    setDisplay(r);
    setAns(isNaN(res) ? ans : res);
    setFreshResult(true);
  };

  // ─── Microphone ───────────────────────────────────────────────────
  const toggleMic = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { showStatus("⚠ Speech not supported in this browser"); return; }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const rec = new SR();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;
    recognitionRef.current = rec;

    rec.onstart  = () => { setIsListening(true); showStatus("🎤 Listening..."); };
    rec.onend    = () => setIsListening(false);
    rec.onerror  = (ev) => {
      setIsListening(false);
      showStatus(ev.error === "not-allowed" ? "⚠ Microphone access denied" : `⚠ ${ev.error}`);
    };
    rec.onresult = (ev) => {
      const transcript = ev.results[0][0].transcript;
      showStatus(`"${transcript}"`);
      const parsed = parseSpeech(transcript, isRad);
      if (parsed) {
        setDisplay(fmt(parsed.value));
        setHistory(transcript);
        setAns(parsed.value);
        setFreshResult(true);
      } else {
        setTimeout(() => showStatus("⚠ Couldn't parse that"), 500);
      }
    };
    rec.start();
  }, [isListening, isRad]);

  // ─── Shared display rendering ────────────────────────────────────
  const displayFontSize = () => {
    const l = display.length;
    if (l <= 6)  return isLandscape ? "34px" : "52px";
    if (l <= 10) return isLandscape ? "26px" : "40px";
    if (l <= 14) return isLandscape ? "20px" : "30px";
    return isLandscape ? "16px" : "24px";
  };

  // ─── PORTRAIT RENDER ─────────────────────────────────────────────
  const portrait = () => (
    <div style={{ display:"flex", flexDirection:"column", height:"100vh", background:C.bg }}>

      {/* Display */}
      <div style={{
        background: `linear-gradient(180deg, ${C.dispBg} 0%, #06060e 100%)`,
        padding: "48px 22px 18px",
        borderBottom: "1px solid rgba(79,195,247,0.07)",
        position: "relative", flexShrink: 0,
      }}>
        <div style={{ color:"rgba(79,195,247,0.35)", fontSize:"12px", fontFamily:"'Share Tech Mono',monospace", textAlign:"right", marginBottom:"4px", minHeight:"16px" }}>
          {history || "\u00A0"}
        </div>
        <div className="scrollable-display" style={{
          color:"#e8f4fd", fontSize: displayFontSize(),
          fontFamily:"'Orbitron',monospace", fontWeight:700,
          textAlign:"right", letterSpacing:"-1px",
          textShadow:"0 0 30px rgba(79,195,247,0.25)",
          overflowX:"auto", whiteSpace:"nowrap",
        }}>
          {display}
        </div>
        <div style={{ display:"flex", justifyContent:"space-between", marginTop:"8px" }}>
          <span style={{ color:"rgba(167,139,250,0.5)", fontSize:"10px", fontFamily:"'Share Tech Mono',monospace", letterSpacing:"2px" }}>
            {memory !== 0 ? `M:${fmt(memory)}` : ""}
          </span>
          <span style={{ color:"rgba(79,195,247,0.4)", fontSize:"10px", fontFamily:"'Share Tech Mono',monospace", letterSpacing:"2px" }}>
            {isRad ? "RAD" : "DEG"} · {xpowMode ? "xʸ MODE" : "NORM"}
          </span>
        </div>
        <div style={{ position:"absolute", bottom:0, left:0, right:0, height:"1px", background:"linear-gradient(90deg,transparent,rgba(79,195,247,0.35),transparent)" }} />
      </div>

      {/* Buttons */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:"10px", padding:"14px", flex:1 }}>
        {/* Row 1 */}
        <Btn label="AC"   type="fn"  onClick={pressAC}                  style={{fontSize:"14px"}} />
        <Btn label="+/−"  type="fn"  onClick={pressSign}                style={{fontSize:"14px"}} />
        <Btn label="%"    type="fn"  onClick={pressPercent}             style={{fontSize:"14px"}} />
        <Btn label="÷"    type="op"  onClick={() => pressOp("÷")}       style={{fontSize:"20px"}} />
        {/* Row 2 */}
        <Btn label="7"    type="num" onClick={() => pressDigit("7")}    style={{fontSize:"22px"}} />
        <Btn label="8"    type="num" onClick={() => pressDigit("8")}    style={{fontSize:"22px"}} />
        <Btn label="9"    type="num" onClick={() => pressDigit("9")}    style={{fontSize:"22px"}} />
        <Btn label="×"    type="op"  onClick={() => pressOp("×")}       style={{fontSize:"20px"}} />
        {/* Row 3 */}
        <Btn label="4"    type="num" onClick={() => pressDigit("4")}    style={{fontSize:"22px"}} />
        <Btn label="5"    type="num" onClick={() => pressDigit("5")}    style={{fontSize:"22px"}} />
        <Btn label="6"    type="num" onClick={() => pressDigit("6")}    style={{fontSize:"22px"}} />
        <Btn label="−"    type="op"  onClick={() => pressOp("−")}       style={{fontSize:"22px"}} />
        {/* Row 4 */}
        <Btn label="1"    type="num" onClick={() => pressDigit("1")}    style={{fontSize:"22px"}} />
        <Btn label="2"    type="num" onClick={() => pressDigit("2")}    style={{fontSize:"22px"}} />
        <Btn label="3"    type="num" onClick={() => pressDigit("3")}    style={{fontSize:"22px"}} />
        <Btn label="+"    type="op"  onClick={() => pressOp("+")}       style={{fontSize:"22px"}} />
        {/* Row 5 */}
        <Btn type="mic" onClick={toggleMic} style={{fontSize:"20px", gridColumn:"span 1"}}
          style={{ fontSize:"20px", background:C.mic.bg, color:C.mic.color,
            border:"1px solid rgba(232,121,249,0.18)", borderRadius:"13px",
            boxShadow:`0 6px 0 ${C.mic.shadow}, 0 10px 18px rgba(0,0,0,0.55), inset 0 1px 0 rgba(232,121,249,0.15)`,
            cursor:"pointer" }}
          className={isListening ? "calc-btn mic-listening" : "calc-btn"}>
          🎤
        </Btn>
        <Btn label="0"    type="num" onClick={() => pressDigit("0")}    style={{fontSize:"22px"}} />
        <Btn label="."    type="fn"  onClick={pressDot}                 style={{fontSize:"22px"}} />
        <Btn label="="    type="eq"  onClick={pressEquals}              style={{fontSize:"22px", textShadow:"0 0 14px rgba(125,211,252,0.7)"}} />
      </div>
    </div>
  );

  // ─── LANDSCAPE RENDER ────────────────────────────────────────────
  const landscape = () => (
    <div style={{ display:"flex", flexDirection:"column", height:"100vh", background:C.bg }}>

      {/* Display */}
      <div style={{
        background: `linear-gradient(180deg, ${C.dispBg} 0%, #06060e 100%)`,
        padding: "10px 20px 10px",
        borderBottom: "1px solid rgba(79,195,247,0.08)",
        position: "relative", flexShrink:0,
        minHeight: "80px", display:"flex", flexDirection:"column", justifyContent:"flex-end",
      }}>
        <div style={{ color:"rgba(79,195,247,0.3)", fontSize:"10px", fontFamily:"'Share Tech Mono',monospace", textAlign:"right", marginBottom:"2px" }}>
          {history || "\u00A0"}
        </div>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end" }}>
          <div style={{ display:"flex", gap:"10px", alignItems:"center" }}>
            <span style={{ color:"rgba(79,195,247,0.4)", fontSize:"9px", fontFamily:"'Share Tech Mono',monospace", letterSpacing:"2px" }}>
              {isRad ? "RAD" : "DEG"}
            </span>
            {memory !== 0 && (
              <span style={{ color:"rgba(167,139,250,0.5)", fontSize:"9px", fontFamily:"'Share Tech Mono',monospace" }}>
                M:{fmt(memory)}
              </span>
            )}
            {xpowMode && (
              <span style={{ color:"rgba(167,139,250,0.7)", fontSize:"9px", fontFamily:"'Share Tech Mono',monospace" }}>
                xʸ MODE
              </span>
            )}
          </div>
          <div className="scrollable-display" style={{
            color:"#e8f4fd", fontSize: displayFontSize(),
            fontFamily:"'Orbitron',monospace", fontWeight:700,
            textAlign:"right", letterSpacing:"-1px",
            textShadow:"0 0 24px rgba(79,195,247,0.25)",
            overflowX:"auto", whiteSpace:"nowrap", maxWidth:"60%",
          }}>
            {display}
          </div>
        </div>
        <div style={{ position:"absolute", bottom:0, left:0, right:0, height:"1px", background:"linear-gradient(90deg,transparent,rgba(79,195,247,0.35),transparent)" }} />
      </div>

      {/* Body: sci-fns left | numpad right */}
      <div style={{ display:"flex", flex:1, overflow:"hidden" }}>

        {/* LEFT — Scientific functions */}
        <div style={{
          display:"grid", gridTemplateColumns:"repeat(5,1fr)",
          gap:"5px", padding:"8px 6px 8px 8px",
          flex:1, alignContent:"center",
          borderRight:"1px solid rgba(79,195,247,0.06)",
        }}>
          {[
            ["sin","cos","tan","( )","AC"],
            ["sin⁻¹","cos⁻¹","tan⁻¹","|x|","⌫"],
            ["ln","log","eˣ","10ˣ","EXP"],
            ["√","x²","xʸ","n!","ANS"],
            ["π","e","M+","MR","MC"],
          ].map((row, ri) => row.map((label, ci) => {
            const isClear = label === "AC";
            const isBack  = label === "⌫";
            const isMode  = label === "MC";
            return (
              <Btn key={`${ri}-${ci}`} label={label} type="fn" small
                onClick={() => {
                  if (isClear) pressAC();
                  else if (isBack) pressBack();
                  else pressSci(label);
                }}
                style={{ height:"100%", minHeight:"36px", fontSize:"10px",
                  ...(isClear ? { color:"#f87171" } : {}),
                  ...(isBack  ? { color:"#fb923c" } : {}),
                }}
              />
            );
          }))}
        </div>

        {/* RIGHT — Number pad */}
        <div style={{
          display:"grid", gridTemplateColumns:"repeat(4,1fr)",
          gap:"5px", padding:"8px 8px 8px 6px",
          width:"230px", flexShrink:0, alignContent:"center",
        }}>
          {/* Row 1 */}
          <Btn label="%"   type="fn" small onClick={pressPercent}          style={{minHeight:"36px"}} />
          <Btn label="+/−" type="fn" small onClick={pressSign}             style={{minHeight:"36px"}} />
          <Btn label="÷"   type="op" small onClick={() => pressOp("÷")}    style={{minHeight:"36px", fontSize:"16px"}} />
          <Btn label="×"   type="op" small onClick={() => pressOp("×")}    style={{minHeight:"36px", fontSize:"16px"}} />
          {/* Row 2 */}
          <Btn label="7"   type="num" small onClick={() => pressDigit("7")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="8"   type="num" small onClick={() => pressDigit("8")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="9"   type="num" small onClick={() => pressDigit("9")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="−"   type="op"  small onClick={() => pressOp("−")}    style={{minHeight:"36px", fontSize:"16px"}} />
          {/* Row 3 */}
          <Btn label="4"   type="num" small onClick={() => pressDigit("4")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="5"   type="num" small onClick={() => pressDigit("5")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="6"   type="num" small onClick={() => pressDigit("6")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="+"   type="op"  small onClick={() => pressOp("+")}    style={{minHeight:"36px", fontSize:"16px"}} />
          {/* Row 4: 1 2 3 + equals spanning 2 rows */}
          <Btn label="1"   type="num" small onClick={() => pressDigit("1")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="2"   type="num" small onClick={() => pressDigit("2")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="3"   type="num" small onClick={() => pressDigit("3")} style={{minHeight:"36px", fontSize:"15px"}} />
          {/* Equals — spans 2 rows */}
          <button
            className="calc-btn"
            onClick={pressEquals}
            style={{
              gridRow:"span 2", background:C.eq.bg, color:C.eq.color,
              border:"1px solid rgba(125,211,252,0.15)", borderRadius:"8px",
              cursor:"pointer", fontFamily:"'Orbitron',monospace", fontWeight:700,
              fontSize:"20px", outline:"none",
              boxShadow:`0 4px 0 ${C.eq.shadow}, 0 6px 14px rgba(0,0,0,0.55), inset 0 1px 0 rgba(125,211,252,0.18), 0 0 16px rgba(14,90,168,0.18)`,
              textShadow:"0 0 14px rgba(125,211,252,0.7)",
            }}>
            =
          </button>
          {/* Row 5 */}
          <button
            className={`calc-btn${isListening ? " mic-listening" : ""}`}
            onClick={toggleMic}
            style={{
              background:C.mic.bg, color:C.mic.color,
              border:"1px solid rgba(232,121,249,0.18)", borderRadius:"8px",
              cursor:"pointer", fontSize:"16px", outline:"none",
              minHeight:"36px",
              boxShadow:`0 4px 0 ${C.mic.shadow}, 0 6px 14px rgba(0,0,0,0.55), inset 0 1px 0 rgba(232,121,249,0.15)`,
            }}>
            🎤
          </button>
          <Btn label="0"   type="num" small onClick={() => pressDigit("0")} style={{minHeight:"36px", fontSize:"15px"}} />
          <Btn label="."   type="fn"  small onClick={pressDot}              style={{minHeight:"36px", fontSize:"18px"}} />
        </div>
      </div>
    </div>
  );

  // ─── Root render ──────────────────────────────────────────────────
  return (
    <>
      <GlobalStyle />

      {/* Orientation toggle (for demo/desktop) */}
      <button
        onClick={() => setIsLandscape(l => !l)}
        style={{
          position:"fixed", top:10, left:10, zIndex:200,
          background: C.togBg, border:`1px solid ${C.togBrd}`,
          color:"rgba(79,195,247,0.7)", borderRadius:"8px",
          padding:"5px 10px", fontSize:"10px", fontFamily:"'Share Tech Mono',monospace",
          cursor:"pointer", letterSpacing:"1px",
        }}>
        {isLandscape ? "↕ PORTRAIT" : "↔ LANDSCAPE"}
      </button>

      {/* Mic status toast */}
      {micStatus && (
        <div key={micStatus} className="status-toast" style={{
          position:"fixed", top:12, left:"50%", transform:"translateX(-50%)",
          background:"rgba(10,10,20,0.9)", border:"1px solid rgba(232,121,249,0.35)",
          borderRadius:"20px", padding:"7px 18px",
          color:"#e879f9", fontSize:"12px", fontFamily:"'Share Tech Mono',monospace",
          zIndex:300, whiteSpace:"nowrap", pointerEvents:"none",
          backdropFilter:"blur(10px)",
        }}>
          {micStatus}
        </div>
      )}

      {isLandscape ? landscape() : portrait()}
    </>
  );
}
