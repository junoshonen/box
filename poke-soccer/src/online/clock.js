// 다른 창을 봐도 느려지지 않는 시계
// 다른 창을 보고 있으면 브라우저가 시계를 늦춘다. 따로 도는 시계(Worker)를 쓰면 늦춰지지 않는다
export function clock(ms, f) {
  let last = 0,
    t;
  const go = () => {
    const n = performance.now();
    if (n - last >= ms * 0.6) {
      last = n;
      f();
    }
  };
  try {
    const w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' })));
    w.onmessage = go;
    t = setInterval(go, 1000);
    return () => {
      w.terminate();
      clearInterval(t);
    };
  } catch {
    t = setInterval(go, ms);
    return () => clearInterval(t);
  }
}
