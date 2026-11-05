import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { readXiaodingWaterState, requestXiaoding, xiaodingMoneyText } from './xiaodingClient.js';

const BRANCH_LABELS = { shower: '淋浴', drinking: '饮水' };

function WaterRecord({ water }) {
  const amount = water.unit === 'CNY' ? xiaodingMoneyText(water.amountYuan) : null;
  return <div className="xiaoding-water-record"><p className="xiaoding-water-device">{water.deviceLabel || `${BRANCH_LABELS[water.kind]}记录`}</p>
    <dl className="life-device-data"><div><dt>服务</dt><dd>{BRANCH_LABELS[water.kind]}</dd></div><div><dt>用水状态</dt><dd>待 Android 同步</dd></div>{water.startedAt ? <div><dt>记录开始</dt><dd>{water.startedAt}</dd></div> : null}{water.endedAt ? <div><dt>记录结束</dt><dd>{water.endedAt}</dd></div> : null}{amount !== null ? <div><dt>记录金额</dt><dd>¥{amount}</dd></div> : null}</dl>
    <details className="xiaoding-cloud-details"><summary>查看平台记录</summary><dl className="life-device-data"><div><dt>记录编号</dt><dd>{water.id}</dd></div><div><dt>平台状态码</dt><dd>{Number.isInteger(water.statusCode) ? water.statusCode : '未返回'}</dd></div></dl></details>
  </div>;
}

export default function XiaodingWaterState({ session }) {
  const [result, setResult] = useState({ state: 'loading' });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setResult({ state: 'loading' });
    requestXiaoding('water/state', { signal: abort.signal }).then(value => {
      if (abort.signal.aborted) return;
      setResult(readXiaodingWaterState(value));
    }).catch(failure => {
      if (abort.signal.aborted) return;
      if (failure.sessionExpired) session.expire();
      else setResult({ state: 'error', message: failure instanceof TypeError ? '校钉用水记录读取失败，请检查连接后重试。' : failure.message });
    });
    return () => abort.abort();
  }, [retry, session.revision, session.expire]);
  const loaded = ['read', 'empty', 'partial'].includes(result.state);
  return <section className="xiaoding-water-state" aria-label="本人云端用水记录"><div className="xiaoding-water-heading"><h4>本人云端记录</h4><button className="icon-button" aria-label="刷新本人用水记录" onClick={() => setRetry(value => value + 1)} disabled={result.state === 'loading'}><RefreshCw size={15}/></button></div>
    {result.state === 'loading' ? <p className="life-note" role="status">正在同步本人用水记录…</p> : result.state === 'error' ? <p className="life-error" role="alert">{result.message}</p> : <>
      <div className="xiaoding-water-sources">{result.sources.map(source => <div key={source.kind}><span>{BRANCH_LABELS[source.kind]}</span><strong data-state={source.state}>{source.state === 'read' ? '已读取记录' : source.state === 'empty' ? '本次无记录' : source.reason === 'project-required' ? '待选择项目' : '读取失败'}</strong></div>)}</div>
      {result.state === 'partial' && result.sources.some(source => source.state === 'unavailable' && source.reason !== 'project-required') ? <p className="life-error" role="alert">部分服务读取失败，无法确认全部用水状态。</p> : null}
      {result.sources.filter(source => source.state === 'unavailable' && source.message).map(source => <p className="life-note" key={source.kind}>{BRANCH_LABELS[source.kind]}：{source.message}</p>)}
      {result.records.map(water => <WaterRecord key={`${water.kind}:${water.id}`} water={water}/>)}
    </>}
    {loaded ? <p className="life-note">{result.state === 'partial' ? '已读取的记录与当前扫码设备尚未核对，设备开停与结算请在 Android 查看。' : result.message || '云端记录与当前扫码设备尚未核对，设备开停与结算请在 Android 查看。'}</p> : null}
  </section>;
}
