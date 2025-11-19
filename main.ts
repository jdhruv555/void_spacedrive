import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, 
  Database, 
  Shield, 
  RefreshCw, 
  Thermometer, 
  Wind, 
  Sparkles, 
  Wand2,
  Command,
  Cpu,
  Zap,
  ArrowRight,
  Terminal,
  Box,
  Layers,
  Hexagon,
  Wifi,
  AlertCircle,
  Maximize2,
  Minimize2,
  ChevronRight
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged,
  signInWithCustomToken
} from 'firebase/auth';
import { 
  getFirestore, 
  doc, 
  setDoc, 
  onSnapshot, 
  updateDoc, 
  deleteDoc, 
  serverTimestamp,
  collection,
  addDoc,
  query,
  orderBy,
  limit,
  getDocs
} from 'firebase/firestore';

/**
 * VOID TERMINAL V3.1 (PATCHED CLI)
 * - Improved Command Parsing (Regex split, prompt sanitization)
 * - Added standard commands (ls, status)
 * - Robust input handling
 */

// --- Firebase Config ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- Gemini API ---
const apiKey = ""; 

async function callGemini(prompt) {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );
    if (!response.ok) throw new Error('API Call Failed');
    const data = await response.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || null;
  } catch (error) {
    console.error("Gemini API Error:", error);
    return null;
  }
}

// --- Utils ---
const stringToBinary = (str) => str.split('').map(c => "00000000".slice(c.charCodeAt(0).toString(2).length) + c.charCodeAt(0).toString(2)).join('');
const binaryToString = (bin) => {
  let str = '';
  for (let i = 0; i < bin.length; i += 8) str += String.fromCharCode(parseInt(bin.slice(i, i + 8), 2));
  return str;
};

// --- Visual Components ---
const WireframeCard = ({ title, desc, icon: Icon }) => (
  <div className="group relative p-8 border border-white/10 hover:border-white/20 bg-black/40 transition-all duration-500 overflow-hidden">
    <div className="absolute inset-0 bg-[linear-gradient(45deg,transparent_25%,rgba(255,255,255,0.02)_50%,transparent_75%)] bg-[length:250%_250%] group-hover:animate-shimmer opacity-0 group-hover:opacity-100"></div>
    <div className="relative z-10">
      <div className="w-12 h-12 mb-6 border border-white/20 flex items-center justify-center rounded-none bg-black">
        <Icon className="w-6 h-6 text-white" />
      </div>
      <h3 className="text-xl font-medium text-white mb-2">{title}</h3>
      <p className="text-white/50 text-sm leading-relaxed">{desc}</p>
    </div>
  </div>
);

const QuantumCell = ({ active, bit, fidelity }) => {
  if (!active) return <div className="w-full pt-[100%] bg-zinc-900/50 border border-zinc-800/50"></div>;
  const isOne = bit === '1';
  const colorClass = isOne ? "bg-rose-500" : "bg-cyan-500"; 
  const opacity = Math.max(0.2, fidelity / 100);
  const scale = Math.max(0.3, fidelity / 100);
  return (
    <div className="relative w-full pt-[100%] overflow-hidden border border-zinc-800 bg-zinc-950">
      <div className={`absolute inset-1.5 rounded-full transition-all duration-300 ${colorClass} shadow-[0_0_12px_currentColor]`} style={{ opacity, transform: `scale(${scale})` }}></div>
    </div>
  );
};

// --- TERMINAL INTERFACE ---

const DashboardInterface = () => {
  // --- State ---
  const [user, setUser] = useState(null);
  const [inputData, setInputData] = useState("");
  const [logs, setLogs] = useState([]);
  const [storedBits, setStoredBits] = useState([]);
  const [fidelity, setFidelity] = useState(100);
  const [temperature, setTemperature] = useState(0.015);
  const [systemState, setSystemState] = useState('CONNECTING');
  const [retrievedData, setRetrievedData] = useState("");
  const [isCompressing, setIsCompressing] = useState(false);
  const [isReconstructing, setIsReconstructing] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  
  // CLI State
  const [commandInput, setCommandInput] = useState("");
  const [cmdHistory, setCmdHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Refs
  const physicsLoop = useRef(null);
  const docRef = useRef(null);
  const logEndRef = useRef(null);
  const terminalInputRef = useRef(null);

  // --- Core Logic Helpers ---
  const appendLog = async (msg, type = 'info') => {
    if (!user) return;
    // Add to local state immediately for responsiveness
    const newLog = { msg, type, time: new Date().toLocaleTimeString().split(' ')[0], timestamp: Date.now() };
    setLogs(prev => [...prev.slice(-49), newLog]); // Keep last 50 locally
    
    // Persist to Firestore
    try {
      const logsCol = collection(db, 'artifacts', appId, 'users', user.uid, 'console_logs');
      await addDoc(logsCol, { ...newLog, timestamp: serverTimestamp() });
    } catch(e) { console.error("Log persist failed", e); }
  };

  // --- Auth & Init ---
  useEffect(() => {
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(auth, __initial_auth_token);
      } else {
        await signInAnonymously(auth);
      }
    };
    initAuth();
    return onAuthStateChanged(auth, (u) => setUser(u));
  }, []);

  // --- Firestore Listeners (Data & Logs) ---
  useEffect(() => {
    if (!user) return;
    
    // 1. Listen to Physics State
    const trapRef = doc(db, 'artifacts', appId, 'users', user.uid, 'quantum_trap', 'active_session');
    docRef.current = trapRef;

    const unsubTrap = onSnapshot(trapRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setStoredBits(data.bits || []);
        setSystemState(data.state || 'IDLE');
        setRetrievedData(data.retrieved || "");
        if (data.input && !inputData) setInputData(data.input); // Only sync input if empty
        if (data.temperature) setTemperature(data.temperature);

        // Offline Decay Calculation
        if (data.lastUpdated && data.state === 'STORING') {
          const now = Date.now();
          const lastTime = data.lastUpdated.toMillis ? data.lastUpdated.toMillis() : now;
          const secondsPassed = (now - lastTime) / 1000;
          const tempFactor = (data.temperature || 0.015) * 1000; 
          const decayAmount = secondsPassed * (2.0 + tempFactor); 
          
          let newFidelity = Math.max(0, (data.fidelity || 100) - decayAmount);
          setFidelity(newFidelity);
        } else {
          setFidelity(data.fidelity || 100);
        }
      } else {
        setSystemState('IDLE'); setStoredBits([]); setFidelity(100);
      }
    });

    // 2. Listen to Logs (Last 20)
    const logsCol = collection(db, 'artifacts', appId, 'users', user.uid, 'console_logs');
    const q = query(logsCol, orderBy('timestamp', 'desc'), limit(20));
    const unsubLogs = onSnapshot(q, (snapshot) => {
      const fetchedLogs = snapshot.docs.map(d => d.data()).reverse();
      // We merge with local logs to prevent jitter, effectively relying on Firestore for history
      setLogs(fetchedLogs);
    });

    return () => { unsubTrap(); unsubLogs(); };
  }, [user]);

  // Auto-scroll logs
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // --- Physics Engine ---
  useEffect(() => {
    if (systemState !== 'STORING' || !user) {
      clearInterval(physicsLoop.current); return;
    }
    physicsLoop.current = setInterval(() => {
      setFidelity(prev => {
        const thermalNoise = temperature * 200; 
        const baseDecay = Math.random() * 0.5;
        const totalDecay = baseDecay + thermalNoise;
        const newF = Math.max(0, prev - totalDecay);
        
        if (Math.random() > 0.7 && docRef.current) {
           updateDoc(docRef.current, { fidelity: newF, temperature, lastUpdated: serverTimestamp() }).catch(()=>{});
        }
        return newF;
      });
      setTemperature(t => Math.max(0.001, t - 0.0001)); // Slow natural cooling
    }, 500);
    return () => clearInterval(physicsLoop.current);
  }, [systemState, user, temperature]);

  // --- Actions (Callable via UI or CLI) ---

  const initializeWrite = async (overrideData = null) => {
    const dataToWrite = overrideData || inputData;
    if (!dataToWrite || !user) return;
    
    setSystemState('ENCODING');
    await appendLog(`> Initiating write sequence: "${dataToWrite.substring(0, 20)}${dataToWrite.length>20?'...':''}"`, 'action');
    
    const binary = stringToBinary(dataToWrite);
    const bits = binary.split('').map(b => ({ val: b, original: b }));
    const newTemp = temperature + (0.005 * bits.length / 10); 
    setTemperature(newTemp);

    await setDoc(docRef.current, { 
      bits, fidelity: 100, temperature: newTemp, state: 'STORING', lastUpdated: serverTimestamp(), input: dataToWrite, retrieved: "" 
    });
    await appendLog(`> Write successful. ${bits.length} qubits entangled. Temp: ${newTemp.toFixed(3)}K`, 'success');
  };

  const applyStabilization = async () => {
    if (!docRef.current) return;
    const cooledTemp = 0.015; 
    setTemperature(cooledTemp);
    const newF = Math.min(100, fidelity + 40);
    setFidelity(newF);
    await updateDoc(docRef.current, { fidelity: newF, temperature: cooledTemp, lastUpdated: serverTimestamp() });
    await appendLog("> QEC Pulse Applied. System Cooled.", 'success');
  };

  const performReadout = async () => {
    if (!docRef.current) return;
    setSystemState('RETRIEVING');
    const currentBinary = storedBits.map(bit => {
      const errorChance = (100 - fidelity) / 100; 
      if (Math.random() < errorChance / 2) return bit.val === '1' ? '0' : '1'; 
      return bit.val;
    }).join('');
    const result = binaryToString(currentBinary);
    await updateDoc(docRef.current, { state: 'IDLE', retrieved: result, lastUpdated: serverTimestamp() });
    setRetrievedData(result);
    await appendLog(`> Wavefunction collapsed. Result: "${result.substring(0,20)}..."`, 'info');
  };

  const resetChamber = async () => {
    if (!docRef.current) return;
    await deleteDoc(docRef.current);
    setInputData(""); setStoredBits([]); setFidelity(100); setTemperature(0.015);
    await appendLog("> Chamber purged. Vacuum state restored.", 'warn');
  };

  // --- AI Actions ---
  const handleCompression = async () => {
    if (!inputData) return;
    setIsCompressing(true);
    await appendLog("> Optimizing payload density via Gemini 1.5...", 'action');
    const prompt = `Compress the following text into a dense, lossless summary. Return ONLY the text: "${inputData}"`;
    const res = await callGemini(prompt);
    if (res) { 
      setInputData(res.trim()); 
      await appendLog("> Compression complete.", 'success'); 
    }
    setIsCompressing(false);
  };

  const handleReconstruction = async () => {
    if (!retrievedData) return;
    setIsReconstructing(true);
    await appendLog("> Attempting AI reconstruction on noisy data...", 'action');
    const prompt = `Reconstruct this noisy text containing bit-flip errors. Return ONLY the reconstructed text: "${retrievedData}"`;
    const res = await callGemini(prompt);
    if (res) { 
      setRetrievedData(res.trim()); 
      await appendLog("> Reconstruction successful.", 'success'); 
    }
    setIsReconstructing(false);
  };

  // --- CLI Logic (PATCHED) ---
  const executeCommand = async (e) => {
    if (e.key === 'Enter') {
      let cmd = commandInput.trim();
      
      // Handle empty command
      if (!cmd) return;

      // Sanitize: Remove leading prompt chars ($ or >) that users might mistakenly type
      cmd = cmd.replace(/^[\$>\s]+/, '');

      setCmdHistory(prev => [...prev, cmd]);
      setHistoryIndex(-1);
      setCommandInput("");
      
      await appendLog(`user@void:~$ ${cmd}`, 'default');

      // Robust Parsing: Split by regex for spaces to handle "write   hello" correctly
      const args = cmd.split(/\s+/);
      const op = args[0].toLowerCase();
      
      // Reconstruct payload carefully
      // We slice args to get everything after op, then join, then strip quotes
      const payload = args.slice(1).join(' ').replace(/^['"]|['"]$/g, '');

      switch(op) {
        case 'write':
          if (payload) {
            setInputData(payload);
            await initializeWrite(payload);
          } else {
            await appendLog("Error: 'write' requires a message. Ex: write hello world", 'error');
          }
          break;
        case 'stabilize':
        case 'cool':
          await applyStabilization();
          break;
        case 'read':
        case 'retrieve':
          await performReadout();
          break;
        case 'optimize':
        case 'compress':
          await handleCompression();
          break;
        case 'reconstruct':
        case 'fix':
          await handleReconstruction();
          break;
        case 'clear':
        case 'purge':
          await resetChamber();
          break;
        case 'ls':
        case 'dir':
          await appendLog("active_session  console_logs  quantum_trap/", 'info');
          break;
        case 'status':
          await appendLog(`System: ${systemState} | Temp: ${temperature.toFixed(3)}K | Fidelity: ${fidelity.toFixed(1)}%`, 'info');
          break;
        case 'help':
          await appendLog("Available commands:", 'info');
          await appendLog("  write <msg>  : Encode data to field", 'default');
          await appendLog("  stabilize    : Apply QEC cooling pulse", 'default');
          await appendLog("  read         : Collapse state & retrieve", 'default');
          await appendLog("  optimize     : AI compression", 'default');
          await appendLog("  reconstruct  : AI error correction", 'default');
          await appendLog("  clear        : Purge vacuum chamber", 'default');
          break;
        default:
          await appendLog(`Command not found: '${op}'. Type 'help' for manual.`, 'error');
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdHistory.length > 0) {
        const newIndex = historyIndex === -1 ? cmdHistory.length - 1 : Math.max(0, historyIndex - 1);
        setHistoryIndex(newIndex);
        setCommandInput(cmdHistory[newIndex]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex !== -1) {
        const newIndex = Math.min(cmdHistory.length - 1, historyIndex + 1);
        setHistoryIndex(newIndex);
        setCommandInput(cmdHistory[newIndex]);
      }
    }
  };

  // --- UI Render ---
  
  const toggleFullScreen = () => setIsFullScreen(!isFullScreen);

  return (
    <div 
      id="console-root" 
      className={`
        transition-all duration-500 ease-in-out bg-[#0a0a0a] border border-zinc-800 shadow-2xl overflow-hidden flex flex-col text-zinc-300 font-mono text-xs relative group
        ${isFullScreen ? 'fixed inset-0 z-[100] rounded-none' : 'w-full h-[600px] rounded-lg'}
      `}
    >
       {/* Window Header */}
       <div className="h-10 border-b border-zinc-800 bg-zinc-950 flex items-center px-4 justify-between select-none z-20 relative shrink-0">
         <div className="flex items-center gap-2">
           <div className="w-3 h-3 rounded-full bg-red-500/20 border border-red-500/50 hover:bg-red-500 hover:scale-110 transition-all cursor-pointer" onClick={resetChamber}></div>
           <div className="w-3 h-3 rounded-full bg-yellow-500/20 border border-yellow-500/50 hover:bg-yellow-500 hover:scale-110 transition-all cursor-pointer" onClick={applyStabilization}></div>
           <div className="w-3 h-3 rounded-full bg-green-500/20 border border-green-500/50 hover:bg-green-500 hover:scale-110 transition-all cursor-pointer" onClick={toggleFullScreen}></div>
         </div>
         <div className="text-zinc-500 font-medium flex items-center gap-2">
           <Terminal size={12} /> 
           Void Terminal {user ? `[${user.uid.slice(0,6)}]` : '[CONNECTING...]'}
         </div>
         <div className="flex items-center gap-3 text-zinc-600">
            <button onClick={toggleFullScreen} className="hover:text-white transition-colors">
              {isFullScreen ? <Minimize2 size={14}/> : <Maximize2 size={14}/>}
            </button>
         </div>
       </div>

       {/* Main Workspace */}
       <div className="flex flex-1 overflow-hidden relative z-10">
          
          {/* LEFT: Status Sidebar */}
          <div className="w-64 border-r border-zinc-800 bg-zinc-950/80 backdrop-blur-sm flex flex-col p-4 gap-4 z-20 shrink-0 hidden md:flex">
            {/* Physics Stats */}
            <div className="flex-1 flex flex-col space-y-4">
               <div className="p-3 bg-black/50 border border-zinc-800 rounded">
                  <div className="flex justify-between text-[10px] uppercase font-bold text-zinc-500 mb-2">
                    <span className="flex items-center gap-1"><Thermometer size={10}/> Temp</span>
                    <span className={temperature > 0.02 ? "text-red-400" : "text-cyan-400"}>{temperature.toFixed(4)} K</span>
                  </div>
                  <div className="w-full bg-zinc-900 h-1 rounded-full overflow-hidden flex">
                     <div className={`h-full transition-all duration-500 ${temperature > 0.02 ? 'bg-red-500' : 'bg-cyan-500'}`} style={{ width: `${(temperature / 0.05) * 100}%` }}></div>
                  </div>
               </div>

               <div className="p-3 bg-black/50 border border-zinc-800 rounded">
                   <div className="flex justify-between text-[10px] uppercase font-bold text-zinc-500 mb-2">
                      <span className="flex items-center gap-1"><Activity size={10}/> Fidelity</span>
                      <span className={fidelity < 50 ? "text-red-400" : "text-green-400"}>{fidelity.toFixed(0)}%</span>
                   </div>
                   <div className="w-full bg-zinc-900 h-1 rounded-full overflow-hidden">
                      <div className={`h-full transition-all duration-300 ${fidelity < 40 ? 'bg-red-500' : 'bg-white'}`} style={{ width: `${fidelity}%` }}></div>
                   </div>
               </div>

               <div className="mt-4 space-y-2">
                 <button onClick={handleCompression} disabled={isCompressing || !inputData} className="w-full bg-indigo-950/30 border border-indigo-900/50 text-indigo-400 hover:bg-indigo-900/50 py-2 rounded text-[10px] flex items-center justify-center gap-2 transition-all">
                    {isCompressing ? <RefreshCw size={12} className="animate-spin"/> : <Sparkles size={12}/>} OPTIMIZE
                 </button>
                 <button onClick={handleReconstruction} disabled={!retrievedData} className="w-full bg-purple-950/30 border border-purple-900/50 text-purple-400 hover:bg-purple-900/50 py-2 rounded text-[10px] flex items-center justify-center gap-2 transition-all">
                    {isReconstructing ? <RefreshCw size={12} className="animate-spin"/> : <Wand2 size={12}/>} RECONSTRUCT
                 </button>
               </div>
            </div>
            
            <div className="border-t border-zinc-800 pt-4">
               <div className="text-[10px] text-zinc-600 mb-2">CONTROLS</div>
               <button onClick={() => initializeWrite(inputData)} disabled={systemState !== 'IDLE'} className="w-full mb-2 bg-zinc-100 text-black hover:bg-white font-bold py-2 rounded-sm disabled:opacity-30 flex justify-center items-center gap-2">
                  <Zap size={12}/> WRITE
               </button>
               <button onClick={applyStabilization} disabled={systemState !== 'STORING'} className="w-full mb-2 border border-cyan-900 bg-cyan-950/30 text-cyan-400 hover:bg-cyan-900/50 py-2 rounded-sm disabled:opacity-30 flex justify-center items-center gap-2">
                  <Wind size={12}/> STABILIZE
               </button>
            </div>
          </div>

          {/* CENTER: Visualizer & CLI */}
          <div className="flex-1 bg-[#050505] relative flex flex-col min-w-0">
             
             {/* Grid Visualization */}
             <div className="flex-1 p-6 overflow-hidden relative border-b border-zinc-800">
                <div className="absolute inset-0 pointer-events-none opacity-20" 
                     style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)', backgroundSize: '20px 20px' }}>
                </div>
                
                <div className="relative z-10 h-full overflow-y-auto custom-scrollbar">
                   {storedBits.length === 0 ? (
                     <div className="h-full flex flex-col items-center justify-center opacity-30 select-none">
                       <Hexagon className="w-24 h-24 mb-6 text-zinc-600 animate-pulse" strokeWidth={0.5} />
                       <p className="tracking-[0.3em] text-sm">VACUUM STATE</p>
                       <p className="text-[10px] mt-2 text-zinc-600">Waiting for excitation...</p>
                     </div>
                   ) : (
                     <div className="grid grid-cols-8 sm:grid-cols-12 lg:grid-cols-16 gap-1 content-start animate-in fade-in duration-500">
                        {storedBits.map((b, i) => (
                          <QuantumCell key={i} active={true} bit={b.val} fidelity={fidelity} />
                        ))}
                     </div>
                   )}
                </div>
             </div>

             {/* Bottom Terminal/CLI */}
             <div className="h-1/3 min-h-[200px] bg-zinc-950 flex flex-col z-20" onClick={() => terminalInputRef.current?.focus()}>
                {/* Logs Area */}
                <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-1 custom-scrollbar" style={{ fontFamily: '"Fira Code", monospace' }}>
                   {logs.map((log, i) => (
                     <div key={i} className="flex gap-3 group hover:bg-zinc-900/30 px-1 rounded-sm">
                       <span className="text-zinc-600 shrink-0 w-16 text-right select-none">{log.time}</span>
                       <span className="text-zinc-500 select-none">│</span>
                       <span className={`${
                         log.type === 'error' ? 'text-red-400' : 
                         log.type === 'success' ? 'text-emerald-400' : 
                         log.type === 'action' ? 'text-amber-400' : 
                         log.type === 'warn' ? 'text-orange-400' : 'text-zinc-300'
                       }`}>
                         {log.msg}
                       </span>
                     </div>
                   ))}
                   <div ref={logEndRef} />
                </div>
                
                {/* CLI Input Line */}
                <div className="h-10 border-t border-zinc-800 flex items-center px-3 gap-2 bg-black">
                   <span className="text-green-500 font-bold select-none">user@void:~$</span>
                   <input 
                     ref={terminalInputRef}
                     type="text" 
                     value={commandInput}
                     onChange={(e) => setCommandInput(e.target.value)}
                     onKeyDown={executeCommand}
                     className="flex-1 bg-transparent border-none focus:outline-none text-zinc-100 placeholder-zinc-700 font-mono text-xs"
                     placeholder="Type a command (e.g., 'write hello', 'stabilize', 'read', 'help')..."
                     autoComplete="off"
                     autoFocus
                   />
                   {systemState !== 'IDLE' && <Activity size={12} className="text-zinc-500 animate-pulse"/>}
                </div>
             </div>
          </div>
       </div>
    </div>
  );
};

// --- Landing Page Wrapper ---

export default function SpacetimeLanding() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToConsole = () => {
    document.getElementById('console-root')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="min-h-screen bg-white text-black font-sans selection:bg-black selection:text-white">
      
      {/* Navbar */}
      <nav className={`fixed top-0 w-full z-50 transition-all duration-300 ${scrolled ? 'bg-white/90 backdrop-blur-md border-b border-zinc-200' : 'bg-transparent'}`}>
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-black rounded-sm flex items-center justify-center text-white shadow-lg">
              <Command size={16} />
            </div>
            <span className="font-bold tracking-tight text-xl">Void</span>
          </div>
          
          <div className="hidden md:flex items-center gap-6 text-xs font-mono font-medium text-zinc-500">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
              MAINNET ACTIVE
            </div>
            <div className="flex items-center gap-2"><Database size={12} /> FIRESTORE</div>
             <div className="flex items-center gap-2"><Cpu size={12} /> GEMINI 1.5</div>
          </div>

          <div className="flex items-center gap-4 text-sm font-medium">
            <button onClick={scrollToConsole} className="bg-black text-white px-5 py-2 rounded-full hover:scale-105 active:scale-95 transition-all shadow-xl">
              Terminal Access
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-40 pb-20 px-6 relative overflow-hidden min-h-[90vh] flex flex-col justify-center">
        {/* Dithering Graphic */}
        <div className="absolute top-0 right-0 w-2/3 h-full opacity-[0.15] pointer-events-none hidden lg:block">
           <div className="w-full h-full" 
                style={{ 
                  backgroundImage: 'radial-gradient(circle, #000 1px, transparent 1px)', 
                  backgroundSize: '8px 8px',
                  maskImage: 'radial-gradient(circle at 70% 50%, black, transparent 70%)'
                }}>
           </div>
        </div>

        <div className="max-w-7xl mx-auto grid lg:grid-cols-2 gap-12 items-center relative z-10">
          <div className="max-w-2xl">
            <div className="inline-block px-3 py-1 bg-zinc-100 rounded-full text-xs font-bold tracking-wider mb-6 text-zinc-500 border border-zinc-200">
              v3.1 CLI RELEASE
            </div>
            <h1 className="text-7xl font-bold tracking-tighter leading-[0.95] mb-8">
              Store data in <br/>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-black via-zinc-600 to-zinc-900">spacetime.</span>
            </h1>
            <p className="text-xl text-zinc-600 mb-10 leading-relaxed max-w-lg">
              The universe is the ultimate hard drive. Use quantum field excitations to store information with infinite density and zero latency.
            </p>
            <div className="flex gap-4">
              <button onClick={scrollToConsole} className="bg-black text-white px-8 py-4 rounded-md font-bold text-lg flex items-center gap-3 hover:bg-zinc-800 transition-all group shadow-2xl">
                Launch Terminal <Terminal className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
              </button>
            </div>
          </div>
        </div>

        {/* App Dashboard Container */}
        <div className="max-w-6xl mx-auto mt-24 relative z-20 animate-in fade-in slide-in-from-bottom-10 duration-1000 delay-200 w-full">
          <div className="absolute -inset-10 bg-gradient-to-r from-rose-500/20 via-purple-500/20 to-cyan-500/20 blur-3xl opacity-30 rounded-[3rem]"></div>
          <DashboardInterface />
        </div>
      </section>

      {/* Features Section */}
      <section className="bg-[#0a0a0a] pt-32 pb-32 px-6 relative overflow-hidden">
        <div className="absolute inset-0 opacity-5" style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '40px 40px' }}></div>
        <div className="max-w-7xl mx-auto relative z-10">
          <div className="grid md:grid-cols-3 gap-6">
            <WireframeCard title="CLI Control" desc="Directly manipulate quantum states using our Command Line Interface. Type 'help' to get started." icon={Terminal} />
            <WireframeCard title="Thermal Dynamics" desc="Real-time heat management systems prevent decoherence. Writing data generates entropy; our cooling lasers remove it." icon={Thermometer} />
            <WireframeCard title="AI Reconstruction" desc="When the laws of physics degrade your data, our Gemini-powered reconstruction algorithms infer the original state." icon={Layers} />
          </div>
        </div>
      </section>
      
      {/* Footer */}
      <footer className="bg-black text-zinc-500 py-12 border-t border-zinc-900 text-sm flex justify-between px-6 max-w-7xl mx-auto">
        <p>&copy; 2025 Void Inc.</p>
        <div className="flex gap-6">
           <span>System Status: Operational</span>
           <span>Region: us-east-quantum</span>
        </div>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #000; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #333; border-radius: 3px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #555; }
      `}</style>
    </div>
  );
}
