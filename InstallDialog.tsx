import { useEffect, useState } from 'react';
import { CloseIcon } from './icons';
import { isStandalone } from './pwa';
import { getTodayDateString } from './time';
import './InstallDialog.css';

/** 放 APK 的位置：把打包好的文件放到 public/pomodoro.apk 即可 */
const APK_URL = '/pomodoro.apk';
const DISMISSED_KEY = 'focus_install_dismissed';

type State = 'hidden' | 'apk' | 'guide';

export default function InstallDialog() {
  const [state, setState] = useState<State>('hidden');

  useEffect(() => {
    if (isStandalone()) return;
    try {
      // 每天最多弹一次
      if (localStorage.getItem(DISMISSED_KEY) === getTodayDateString()) return;
    } catch {
      return;
    }

    let alive = true;
    fetch(APK_URL, { method: 'HEAD' })
      .then((response) => {
        if (alive) setState(response.ok ? 'apk' : 'guide');
      })
      .catch(() => {
        if (alive) setState('guide');
      });

    return () => {
      alive = false;
    };
  }, []);

  if (state === 'hidden') return null;

  const dismiss = (): void => {
    try {
      localStorage.setItem(DISMISSED_KEY, getTodayDateString());
    } catch {
      // 存不进去就下次再弹
    }
    setState('hidden');
  };

  return (
    <div className="install" role="dialog" aria-modal="true" aria-label="安装到手机">
      <div className="install__panel">
        <button type="button" className="install__close" onClick={dismiss} aria-label="关闭">
          <CloseIcon />
        </button>

        <h2 className="install__title">装到手机上用</h2>

        {state === 'apk' ? (
          <>
            <p className="install__text">下载 Android 版直接安装，或用浏览器菜单添加到主屏幕。</p>
            <a className="btn btn--primary install__action" href={APK_URL} download>
              下载 Android 版（APK）
            </a>
          </>
        ) : (
          <>
            <p className="install__text">
              用浏览器菜单里的「添加到主屏幕」或「安装应用」，装完就能离线打开、后台计时不断。
            </p>
            <button type="button" className="btn install__action" onClick={dismiss}>
              我知道了
            </button>
          </>
        )}

        <button type="button" className="install__later" onClick={dismiss}>
          以后再说
        </button>
      </div>
    </div>
  );
}
