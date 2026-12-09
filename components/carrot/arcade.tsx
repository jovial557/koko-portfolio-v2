"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import styles from "./carrot.module.css";

export const gameIds = ["tic", "snake", "word", "rps", "memory", "adventure"] as const;
export type ArcadeGame = typeof gameIds[number];
const labels = {
  en: ["Tic Tac Toe", "Carrot Snake", "Guess the Word", "Rock Paper Scissors", "Memory Match", "Carrot's Little Adventure"],
  ja: ["三目並べ", "キャロットスネーク", "単語当て", "じゃんけん", "神経衰弱", "キャロットの小さな冒険"],
};
export function ArcadeMenu({onSelect,disabled}:{onSelect:(game:ArcadeGame)=>void;disabled:boolean}) {
  const ja = useLocale()==="ja";
  return <div className={styles.arcadeMenu}>{gameIds.map((game,i)=><button type="button" key={game} disabled={disabled} onClick={()=>onSelect(game)}><span>[0{i+1}]</span> {labels[ja?"ja":"en"][i]}</button>)}</div>;
}
type Direction = [number,number];
const size=10;
const initialSnake=()=>({body:[54,53,52],food:57,score:0,done:false});
type SnakeState=ReturnType<typeof initialSnake>;
function tick(s:SnakeState,dir:Direction):SnakeState {
  if(s.done)return s;
  const head=s.body[0], x=head%size+dir[0], y=Math.floor(head/size)+dir[1], next=y*size+x;
  const eating=next===s.food;
  if(x<0||x>=size||y<0||y>=size||(eating?s.body:s.body.slice(0,-1)).includes(next))return {...s,done:true};
  const body=[next,...s.body];if(!eating)body.pop();
  const free=Array.from({length:size*size},(_,i)=>i).filter(i=>!body.includes(i));
  return {body,food:eating?(free[Math.floor(Math.random()*free.length)]??-1):s.food,score:s.score+Number(eating),done:free.length===0};
}
function Snake({active,ja}:{active:boolean;ja:boolean}){
  const [s,setS]=useState(initialSnake),[running,setRunning]=useState(false);
  const dir=useRef<Direction>([1,0]),nextDir=useRef<Direction>([1,0]);
  const area=useRef<HTMLDivElement>(null);
  function steer(d:Direction){if(d[0]===-dir.current[0]&&d[1]===-dir.current[1])return;nextDir.current=d;}
  useEffect(()=>{if(!active||!running||s.done)return;const timer=window.setInterval(()=>{dir.current=nextDir.current;setS(v=>tick(v,dir.current));},180);return()=>window.clearInterval(timer);},[active,running,s.done]);
  function start(){dir.current=[1,0];nextDir.current=[1,0];setS(initialSnake());setRunning(true);area.current?.focus();}
  return <div ref={area} tabIndex={0} className={styles.arcadePanel} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setRunning(false);}} onKeyDown={e=>{const dirs:Record<string,Direction>={ArrowUp:[0,-1],w:[0,-1],ArrowDown:[0,1],s:[0,1],ArrowLeft:[-1,0],a:[-1,0],ArrowRight:[1,0],d:[1,0]};if(dirs[e.key]){e.preventDefault();e.stopPropagation();steer(dirs[e.key]);}}}>
    <div>{ja?"にんじん":"Carrots"}: {s.score} {s.done?(ja?"・終了":" · Game over"):""}</div>
    <div className={styles.snakeGrid} aria-label={ja?"スネークの盤面":"Snake board"}>{Array.from({length:100},(_,i)=><span key={i} data-kind={s.body[0]===i?"head":s.body.includes(i)?"body":s.food===i?"food":"empty"}>{s.body[0]===i?"🐰":s.food===i?"🥕":""}</span>)}</div>
    <div className={styles.arcadeControls}><button type="button" disabled={!active} onClick={start}>{ja?"スタート / リセット":"Start / restart"}</button><button type="button" disabled={!active||s.done} onClick={()=>{setRunning(v=>!v);area.current?.focus();}}>{running?(ja?"一時停止":"Pause"):(ja?"再開":"Resume")}</button></div>
    <div className={styles.arcadeControls}>{([["↑",[0,-1]],["←",[-1,0]],["↓",[0,1]],["→",[1,0]]] as [string,Direction][]).map(([key,d])=><button type="button" key={key} disabled={!active} onClick={()=>steer(d)}>{key}</button>)}</div>
  </div>;
}
const words=["DESIGN","CARROT","PIXEL","MOTION","COLOR","STUDIO","BUNNY","FONTS"];
function Word({ja}:{ja:boolean}){
  const [word,setWord]=useState(()=>words[Math.floor(Math.random()*words.length)]),[guesses,setGuesses]=useState<string[]>([]);
  const misses=guesses.filter(l=>!word.includes(l)).length,won=[...word].every(l=>guesses.includes(l)),done=won||misses>=6;
  return <div className={styles.arcadePanel}><div>{ja?"英単語を当ててね！":"Guess my secret word!"}</div><div className={styles.wordDisplay}>{[...word].map(l=>guesses.includes(l)||done?l:"_").join(" ")}</div><div role="status">{won?(ja?"正解！":"You got it!"):done?(ja?"ゲーム終了":"Game over"):(ja?"残り":"Guesses left")+": "+(6-misses)}</div><div className={styles.letterGrid}>{[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map(l=><button key={l} type="button" disabled={done||guesses.includes(l)} onClick={()=>setGuesses(v=>v.includes(l)?v:[...v,l])}>{l}</button>)}</div><button className={styles.arcadeLink} type="button" onClick={()=>{setWord(words[Math.floor(Math.random()*words.length)]);setGuesses([]);}}>{ja?"もう一回":"Play again"}</button></div>;
}
function Rps({ja}:{ja:boolean}){
  const [score,setScore]=useState([0,0]),[last,setLast]=useState<[number,number]|null>(null);
  const symbols=["✊","✋","✌️"],names=ja?["グー","パー","チョキ"]:["Rock","Paper","Scissors"];
  const done=score.some(n=>n>=2);
  function choose(i:number){if(done)return;const j=Math.floor(Math.random()*3);setLast([i,j]);setScore(([a,b])=>[(i-j+3)%3===1?a+1:a,(j-i+3)%3===1?b+1:b]);}
  return <div className={styles.arcadePanel}><div>{ja?"先に2勝した方が勝ち！":"First to two wins!"}</div><div className={styles.arcadeControls}>{symbols.map((s,i)=><button key={i} disabled={done} type="button" aria-label={names[i]} onClick={()=>choose(i)}>{s} {names[i]}</button>)}</div><div>{ja?"あなた":"You"} {score[0]} — {score[1]} Carrot</div>{last&&<div role="status">{symbols[last[0]]} vs {symbols[last[1]]} · {last[0]===last[1]?(ja?"あいこ":"Tie"):(last[0]-last[1]+3)%3===1?(ja?"あなたの勝ち":"You win this round"):(ja?"キャロットの勝ち":"Carrot wins this round")}</div>}{done&&<div>{score[0]>=2?(ja?"おめでとう！":"You win the match!"):(ja?"僕の勝ち！":"Carrot wins the match!")}</div>}<button type="button" className={styles.arcadeLink} onClick={()=>{setScore([0,0]);setLast(null);}}>{ja?"もう一回":"Play again"}</button></div>;
}
function shuffled(){const a=["🐰","🥕","🍓","🌷","🍄","⭐","🐰","🥕","🍓","🌷","🍄","⭐"];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function Memory({ja}:{ja:boolean}){
  const [cards,setCards]=useState(shuffled),[open,setOpen]=useState<number[]>([]),[matched,setMatched]=useState<number[]>([]),[moves,setMoves]=useState(0);
  useEffect(()=>{if(open.length!==2)return;const [a,b]=open;const timer=window.setTimeout(()=>{if(cards[a]===cards[b])setMatched(m=>[...m,a,b]);setOpen([]);},650);return()=>window.clearTimeout(timer);},[open,cards]);
  return <div className={styles.arcadePanel}><div role="status">{matched.length===cards.length?(ja?"全部そろった！":"All pairs found!"):(ja?"ペア":"Pairs")+": "+matched.length/2+"/6"} · {ja?"回数":"Moves"}: {moves}</div><div className={styles.memoryGrid}>{cards.map((c,i)=><button type="button" key={i} aria-label={(ja?"カード ":"Card ")+(i+1)+(open.includes(i)||matched.includes(i)?" "+c:"")} disabled={open.length===2||matched.includes(i)||open.includes(i)} onClick={()=>{if(open.length===1)setMoves(v=>v+1);setOpen(v=>v.length<2&&!v.includes(i)?[...v,i]:v);}}>{open.includes(i)||matched.includes(i)?c:"?"}</button>)}</div><button type="button" className={styles.arcadeLink} onClick={()=>{setCards(shuffled());setOpen([]);setMatched([]);setMoves(0);}}>{ja?"もう一回":"Play again"}</button></div>;
}
const story={
  en:[{text:"You and Carrot find a tiny door beneath the garden. What now?",choices:[["Open the door",1],["Follow the fireflies",2]]},{text:"A sleepy mushroom keeper offers you a key.",choices:[["Trade a carrot",3],["Ask about the garden",4]]},{text:"The fireflies lead to a pond with a paper boat.",choices:[["Board the boat",5],["Follow the shore",4]]},{text:"The key opens a treasure chest full of golden carrots. You found the treasure!",choices:[]},{text:"You discover a secret picnic spot. Carrot shares a snack. A lovely ending.",choices:[]},{text:"The boat carries you to a moonlit island. You found Carrot's secret home!",choices:[]}],
  ja:[{text:"キャロットと庭の下に小さな扉を見つけた。どうする？",choices:[["扉を開ける",1],["ホタルを追う",2]]},{text:"眠そうなキノコの番人が鍵を差し出した。",choices:[["にんじんと交換する",3],["庭について聞く",4]]},{text:"ホタルの先には紙の船が浮かぶ池があった。",choices:[["船に乗る",5],["岸を歩く",4]]},{text:"鍵で宝箱を開けると金色のにんじんがいっぱい！お宝発見！",choices:[]},{text:"秘密のピクニック場所を発見。キャロットとおやつを食べた。",choices:[]},{text:"月明かりの島に到着。キャロットの秘密のおうちを見つけた！",choices:[]}]
} as const;
function Adventure({ja}:{ja:boolean}){const [node,setNode]=useState(0);const scene=story[ja?"ja":"en"][node];return <div className={styles.arcadePanel}><div>{scene.text}</div><div className={styles.arcadeMenu}>{scene.choices.map(([label,next])=><button key={next} type="button" onClick={()=>setNode(next)}>{label}</button>)}</div>{!scene.choices.length&&<button type="button" className={styles.arcadeLink} onClick={()=>setNode(0)}>{ja?"最初から":"Start again"}</button>}</div>;}
export function Arcade({game,active,onExit}:{game:Exclude<ArcadeGame,"tic">;active:boolean;onExit:()=>void}){
 const ja=useLocale()==="ja";
 return <div className={styles.arcadePanel}><div className={styles.gameTitle}>{labels[ja?"ja":"en"][gameIds.indexOf(game)]}</div><fieldset disabled={!active} className={styles.arcadeField}>{game==="snake"?<Snake active={active} ja={ja}/>:game==="word"?<Word ja={ja}/>:game==="rps"?<Rps ja={ja}/>:game==="memory"?<Memory ja={ja}/>:<Adventure ja={ja}/>}</fieldset><button type="button" className={styles.arcadeLink} onClick={onExit}>{ja?"［ゲーム一覧に戻る］":"[ Back to games ]"}</button></div>;
}
