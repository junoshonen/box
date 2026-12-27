// Settings of this device: sound, vibration, the height of the camera, picture quality, and what a draw in practice leads to.
import * as snd from './sound.js?v=38';
import { LEVELS, seg } from './card.js?v=38';

const KEY = 'pokesoccer.set', ok = (v, d) => ([0, 1, 2].includes(v) ? v : d);
let S = {}; try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* first visit */ }
export const set = { cam: ok(S.cam, 1), q: ok(S.q, 2), ko: S.ko === 1 ? 1 : 0 };
const put = (k, v) => { set[k] = v; try { localStorage.setItem(KEY, JSON.stringify(set)); } catch (e) { /* private mode */ } };
export function drawSettings(box, changed) {
  const go = (k) => (v) => { put(k, v); changed(); drawSettings(box, changed); }, ON = ['끔', '켬'], again = () => drawSettings(box, changed);
  box.replaceChildren(
    seg('소리', ON, snd.soundOn() ? 1 : 0, (v) => { snd.setSound(!!v); again(); }), ...(snd.canBuzz() ? [seg('진동', ON, snd.buzzOn() ? 1 : 0, (v) => { snd.setBuzz(!!v); again(); })] : []),
    seg('카메라 높이', LEVELS, set.cam, go('cam')), seg('화질', ['낮음', '보통', '높음'], set.q, go('q')), seg('연습 경기 무승부', ['그대로 끝', '연장전, 승부차기'], set.ko, go('ko')),
  );
}
