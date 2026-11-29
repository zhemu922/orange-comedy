import { ArrowRight } from "lucide-react";
import { upstreamSkillReuse } from "@/lib/skill-catalog";

export function UpstreamSkillCatalog() {
  return (
    <section className="upstream-skill-module" aria-labelledby="upstream-skill-title">
      <div className="upstream-skill-heading">
        <div>
          <span>OPEN SOURCE SKILL SOURCES</span>
          <h2 id="upstream-skill-title">已接入的开源技能</h2>
          <p>
            五个生产阶段直接加载 drama-skills 的 MIT 原文；故事开发与剧本写作按需引用
            screenwriting-skills 的 26 项编剧方法，避免把无关技能全部注入同一轮。
          </p>
        </div>
        <div className="upstream-skill-links">
          <a href="https://github.com/zenstory-ai/drama-skills" target="_blank" rel="noreferrer">
            drama-skills <ArrowRight size={13} />
          </a>
          <a
            href="https://github.com/jtydhr88/screenwriting-skills"
            target="_blank"
            rel="noreferrer"
          >
            screenwriting-skills <ArrowRight size={13} />
          </a>
        </div>
      </div>
      <div className="upstream-skill-grid">
        {upstreamSkillReuse.map((item) => (
          <article className="upstream-skill-item" key={item.id}>
            <div className="upstream-skill-item-top">
              <b>{item.name}</b>
              <span
                className={
                  item.integrated ? "upstream-status-integrated" : "upstream-status-limited"
                }
              >
                {item.integrated ? "方法已复用" : "功能暂不支持"}
              </span>
            </div>
            <small>
              {item.id} · {item.area}
            </small>
            <p>{item.detail}</p>
          </article>
        ))}
      </div>
      <div className="upstream-skill-license">
        许可：MIT <span>·</span> 原始许可与版权声明见{" "}
        <code>skills/licenses/zenstory-drama-skills-MIT.txt</code>
      </div>
    </section>
  );
}
