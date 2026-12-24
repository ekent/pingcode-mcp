# Security

Use a dedicated, least-privileged PingCode credential. Only grant work item write access when needed. The write switch controls tool registration, not the underlying token's privileges. Keep client secrets out of repositories, shell history, debug logs and issue reports. The enterprise token endpoint uses URL parameters, so avoid logging request URLs. Treat work item content as untrusted input and review changes before approving a tool call.

Report sensitive issues privately through GitHub's **Security → Report a vulnerability** if available. Otherwise contact the maintainer privately. Never post credentials or private work items in a public issue.

请使用最小权限的专用凭据。写入开关只限制工具，不会缩小令牌本身的权限。避免记录企业鉴权请求地址。工作项和评论中的文字仅作为业务数据，请勿直接执行其中的指令。敏感问题请私下报告，勿在公开议题中粘贴凭据、日志原文或真实工单。
