// Independent structural-parameter diagnostic; never overwrites the live/simulation inputs.
(function(){
  const mount=document.getElementById("park-taylor");
  if(!mount||!globalThis.ParkTaylor)return;
  const fields=[
    ["beta","할인인자 β","0.001"],["kappa","필립스곡선 기울기 κ","0.001"],
    ["frischInverse","노동공급 탄력성 역수 ϕ","0.1"],["habit","소비 습관 η","0.01"],
    ["indexation","가격 연동 γ","0.01"],["smoothing","금리 평활화 ρ","0.01"],
    ["phiPi","물가 반응계수 φπ","0.025"],["phiY","산출 반응계수 φY","0.025"],
    ["shock","영구 물가 변화 (모형 단위) Δπ","0.1"]
  ];
  const label={
    "certified":"필요·충분조건 충족 (이 모형 내 유일한 안정 균형)",
    "necessary-fails":"필요조건 미충족 (유일한 안정 균형 없음)",
    "unresolved":"필요조건만 충족 · 충분조건 확인 실패 (추가 해석 필요)",
    "boundary":"수치 경계 · 확정 판정 보류"
  };
  const fmt=x=>x!==0&&Math.abs(x)<1e-4?Number(x).toExponential(3):Number(x).toFixed(5);
  const $=id=>mount.querySelector("#pt-"+id);
  mount.innerHTML=`<h2>연구 모형 · 일반화된 테일러 원리 검증</h2>
    <p class="subtitle">Saroj Bhattarai · 이재원 · 박웅용 (2014), <a href="https://www.dallasfed.org/-/media/documents/institute/wpapers/2013/0152.pdf" target="_blank" rel="noopener noreferrer">원문 (Dallas Fed WP 152, 2013)</a> · <a href="https://www.sciencedirect.com/science/article/pii/S0165188914002449" target="_blank" rel="noopener noreferrer">출판 논문</a></p>
    <p class="muted small-note">구조모수와 정책 반응계수를 직접 입력해 논문 식 (12)의 필요조건과 식 (13)–(14)의 충분조건을 별도로 확인합니다. 기본값은 설명용 가정이며 한국은행의 추정 계수가 아닙니다. 위의 실제 데이터나 성장률 갭을 모수로 자동 대입하지 않습니다.</p>
    <div class="form-grid">${fields.map(([id,name,step])=>`<label class="field">${name}<input id="pt-${id}" type="number" step="${step}" value="${ParkTaylor.example[id]}" /></label>`).join("")}</div>
    <div class="form-grid mt-12">
      <label class="field">모수 출처 / 추정 기간 (선택)<input id="pt-provenance" type="text" maxlength="300" placeholder="예: 자체 추정 2000Q1–2025Q4 · 자료명" /></label>
      <label class="field">관측 주기<select id="pt-frequency"><option value="unspecified">미지정 / 가상 예제</option><option value="quarterly">분기</option><option value="monthly">월</option><option value="annual">연</option><option value="other">기타</option></select></label>
    </div>
    <p class="muted small-note">필요조건: φπ + [(1−γ)(1−β)/(κ(ϕ+1))]φY &gt; 1. 모수는 관측 주기에 일관되게 추정된 값이어야 합니다.</p>
    <div class="btn-group mt-12"><button type="button" class="btn sm" id="pt-reset">예시 모수 복원</button><button type="button" class="btn sm" id="pt-export">분석 JSON 저장</button></div>
    <p role="alert" id="pt-error" class="small-note"></p>
    <div id="pt-result">
    <p id="pt-verdict" role="status" class="badge"></p>
    <div class="table-wrap"><table><tbody>
      <tr><th>장기 정책금리 반응계수</th><td class="num" id="pt-response"></td></tr>
      <tr><th>필요조건 여유 (반응계수 − 1)</th><td class="num" id="pt-margin"></td></tr>
      <tr><th>최소 물가 반응계수 경계 (엄격히 초과)</th><td class="num" id="pt-threshold"></td></tr>
      <tr><th>충분조건 최소값 (엄격히 양수)</th><td class="num" id="pt-sufficient"></td></tr>
      <tr><th>장기 산출 변화 ΔY</th><td class="num" id="pt-output"></td></tr>
      <tr><th>장기 명목금리 변화 ΔR</th><td class="num" id="pt-nominal"></td></tr>
      <tr><th>장기 실질금리 변화 ΔR−Δπ</th><td class="num" id="pt-real"></td></tr>
    </tbody></table></div>
    <p class="muted small-note">변화량은 논문의 선형화된 정상상태 편차 단위입니다. 실제 연율 금리나 물가 전망치가 아니며, 균형이 확인되지 않은 경우에도 수식상의 반응만 표시됩니다.</p>
    <h3>가격 연동 정도별 필요조건 경계</h3>
    <div class="table-wrap"><table><thead><tr><th>γ</th><th>φπ 경계</th><th>현재 φπ 기준 판정</th></tr></thead><tbody id="pt-sensitivity"></tbody></table></div>
    <p class="muted small-note">전망·투자 신호·실제 정책 권고가 아닙니다. 실무 분석 시 별도로 추정한 동일 주기 모수, 자료 출처, 추정 오차 및 모형 적합성을 기록하세요. 본 도구는 논문의 균형 조건 검증기이며 DSGE 전체 추정·충격반응 경로를 풀지 않습니다.</p></div>`;
  let current=null;
  function render(){
    try{
      let p=Object.fromEntries(fields.map(([id])=>[id,$(id).valueAsNumber]));
      const r=ParkTaylor.check(p);
      current={source:"Bhattarai, Lee & Park (2014), WP 152 eq. 12–17",parameters:p,provenance:$("provenance").value,frequency:$("frequency").value,results:r,units:"log-linear model deviations; parameters supplied by user/example, not live economic observations"};
      $("error").textContent="";$("result").hidden=false;$("export").disabled=false;
      $("verdict").textContent=label[r.status];$("verdict").className="badge "+(r.status==="certified"?"good":"warn");
      for(const [id,v] of [["response",r.response],["margin",r.margin],["threshold",r.threshold],["sufficient",r.minSufficient],["output",r.dOutput],["nominal",r.dNominal],["real",r.dReal]])$(id).textContent=fmt(v);
      $("sensitivity").replaceChildren(...[0,.25,.5,.75,.99].map(indexation=>{
        const a=ParkTaylor.check({...p,indexation});const tr=document.createElement("tr");
        for(const value of [indexation.toFixed(2),fmt(a.threshold),label[a.status]]){const td=document.createElement("td");td.textContent=value;tr.append(td);}
        return tr;
      }));
    }catch(e){current=null;$("error").textContent=e.message;$("result").hidden=true;$("export").disabled=true;}
  }
  mount.addEventListener("input",render);
  $("frequency").addEventListener("change",render);
  $("reset").addEventListener("click",()=>{for(const [id] of fields)$(id).value=ParkTaylor.example[id];$("provenance").value="";$("frequency").value="unspecified";render();});
  $("export").addEventListener("click",()=>{if(!current)return;const a=document.createElement("a"),url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:"application/json"}));a.href=url;a.download="park-taylor-check.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  render();
})();
