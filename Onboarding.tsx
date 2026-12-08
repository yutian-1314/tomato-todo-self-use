import { useEffect, useState } from 'react';
import './Onboarding.css';

const ONBOARDED_KEY = 'focus_onboarded';

const STEPS = [
  '选一种计时方式：正计时、倒计时或番茄钟。',
  '在下方加一条今天要做的事，点它就开始计时。',
  '点「完成并记录」保存，统计页会自动更新。',
];

export default function Onboarding() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // 挂载后再读，避免服务端和首次客户端渲染不一致
    try {
      setVisible(localStorage.getItem(ONBOARDED_KEY) === null);
    } catch {
      setVisible(false);
    }
  }, []);

  if (!visible) return null;

  const dismiss = (): void => {
    try {
      localStorage.setItem(ONBOARDED_KEY, '1');
    } catch {
      // 存不进去就下次再提示
    }
    setVisible(false);
  };

  return (
    <section className="card onboarding">
      <h2 className="onboarding__title">三步开始</h2>
      <ol className="onboarding__steps">
        {STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <button type="button" className="btn onboarding__dismiss" onClick={dismiss}>
        知道了
      </button>
    </section>
  );
}
