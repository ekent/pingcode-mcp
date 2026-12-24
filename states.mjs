import { get, patchState } from "./api.mjs";

export async function workitem(key, params = {}) {
  let id = key;
  if (/-\d+$/.test(key)) {
    const d = await get("pjm/workitems", { keywords: key });
    const matches = d.values.filter(
      (i) => i.whole_identifier?.toUpperCase() === key.toUpperCase(),
    );
    if (matches.length !== 1) throw Error("未找到唯一匹配的工作项");
    id = matches[0].id;
  }
  const item = await get("pjm/workitems/" + encodeURIComponent(id), params);
  if (
    item.id !== id ||
    (id !== key && item.whole_identifier?.toUpperCase() !== key.toUpperCase())
  )
    throw Error("工作项编号不匹配");
  return item;
}

const blocked = (s) => s.type === "closed" || /关闭|^closed?$/i.test(s.name);
export async function states(item) {
  const result = [];
  for (let page_index = 0; ; page_index++) {
    const page = await get("pjm/workitem/workitem_states", {
      project_id: item.project.id,
      workitem_type_id: item.type.id,
      page_size: 50,
      page_index,
    });
    if (!page.values.length || page.page_index !== page_index)
      throw Error("无法读取完整状态列表");
    for (const { id, name, type } of page.values)
      result.push({ id, name, type, blocked: blocked({ name, type }) });
    if (result.length >= page.total) return result;
  }
}

export async function updateState({ key, expected_state, target_state }) {
  const item = await workitem(key);
  if (item.is_archived || item.is_deleted)
    throw Error("不修改已归档或已删除的工作项");
  const list = await states(item);
  const targets = list.filter((s) => s.name === target_state);
  if (targets.length !== 1 || !targets[0].id)
    throw Error("目标状态不存在或重名，请核对状态列表");
  const target = targets[0];
  if (target.blocked) throw Error("禁止转入关闭类状态，由产品验收处理");
  const result = {
    key: item.whole_identifier,
    from: item.state.name,
    to: target.name,
  };
  if (item.state.id === target.id) return { ...result, changed: false };
  const latest = await workitem(item.id);
  if (
    item.state.name !== expected_state ||
    latest.state.id !== item.state.id ||
    latest.state.name !== expected_state ||
    latest.project.id !== item.project.id ||
    latest.type.id !== item.type.id ||
    latest.is_archived ||
    latest.is_deleted
  )
    throw Error("工作项与预期不符，请重新查询后再操作");
  try {
    await patchState(item.id, target.id);
  } catch (e) {
    if (/^PingCode HTTP 4\d\d$/.test(e.message))
      throw Error(e.message + "，请核对权限和状态流转规则");
    throw Error("写入结果未知，请先回查工作项，不要直接重试");
  }
  const after = await workitem(item.id).catch(() => null);
  if (after?.state?.id !== target.id)
    throw Error("未确认目标状态，请先回查工作项");
  return { ...result, changed: true };
}
