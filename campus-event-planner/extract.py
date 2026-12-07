#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""LLM 抽取层（W6）：一句话需求 → 结构化 esports.json + 定位/招商正文

职责（TDD §5.5 ①）：
- 把一句中文需求抽成结构化字段（实体抽取 + 字段映射 + 知识库补全预算/风险/判罚）
- 同时产出定位正文（background）与招商正文（sponsorship.summary）
- 单模型单次调用（P1），温度 0.1，response_format=json_object
- 三 provider 降级链：DeepSeek(默认) → Qwen → GLM，全部「禁用思考」
- 兜底：无 key / 全链路失败 → templates/default_esports.json（永不 0 份）

抄 EKAM_ backend/app/services/llm_client.py 的 LLM 调用模式，
改用国内 OpenAI 兼容 HTTP（只换 base_url + api_key + model 三要素）。
"""


def is_available():
    """TODO(W6.3): 检测是否配置了任一 provider 的 API key。"""
    pass


def _extract_json(text):
    """TODO(W6.1): 从 LLM 返回文本中稳健解析出 JSON（容错代码块围栏等）。"""
    pass


def complete_json(system, user, max_tokens=4000, temperature=0.1):
    """TODO(W6.1): 三 provider 降级链 + 重试退避 + 禁用思考，返回解析后的 dict。"""
    pass


if __name__ == "__main__":
    # TODO(W6.3): is_available() → complete_json() → 校验必问齐全 → 写 esports.json → 兜底
    pass
