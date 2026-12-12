import { describe, it } from "node:test";
import assert           from "node:assert/strict";

const { MASTER_SCOPE_PERMISSION, masterScopeGranted, dataScopeKeyId, checkPermission } = await import("../../lib/rbac.js");
const { isValidPermissionList } = await import("../../lib/admin/key-policy.js");
const { applyTrustedToolContext } = await import("../../lib/jsonrpc.js");
const { assertAllWorkspacesAuthorized } = await import("../../lib/memory/read/WorkspaceScope.js");
const { withSessionRowAuthorization, resolveRowAuthorization } = await import("../../lib/tools/row-authorization.js");

const KEY_ID = "550e8400-e29b-41d4-a716-446655440000";
const session = (permissions, extra = {}) => ({
  authenticated: true, keyId: KEY_ID, groupKeyIds: [KEY_ID, "other-key"], permissions,
  defaultWorkspace: null, mode: null, sessionId: "s1", isMaster: false, ...extra
});

describe("master_scope 표지 권한", () => {
  it("표지가 있을 때만 데이터 범위 키를 비운다", () => {
    assert.equal(MASTER_SCOPE_PERMISSION, "master_scope");
    assert.equal(masterScopeGranted(["read", "master_scope"]), true);
    assert.equal(masterScopeGranted(["read"]), false);
    assert.equal(masterScopeGranted(null), false);
    assert.equal(dataScopeKeyId(KEY_ID, ["read", "write", "master_scope"]), null);
    assert.equal(dataScopeKeyId(KEY_ID, ["read", "write"]), KEY_ID);
  });

  it("키 권한 목록에 표지로 들어가고 단독으로는 거부된다", () => {
    assert.equal(isValidPermissionList(["read", "write", "master_scope"]), true);
    assert.equal(isValidPermissionList(["master_scope"]), false);
  });

  it("도구 맥락: 마스터 소유 범위를 쓰되 마스터 신분과 도구 권한은 키 그대로다", () => {
    const args = applyTrustedToolContext({ name: "recall", arguments: {} }, session(["read", "write", "master_scope"]));
    assert.equal(args._keyId, null);
    assert.equal(args._groupKeyIds, null);
    assert.equal(args._isMaster, false);
    assert.deepEqual(args._permissions, ["read", "write", "master_scope"]);
    assert.equal(checkPermission(args._permissions, "memory_consolidate", args._isMaster).allowed, false);
    assert.equal(checkPermission(args._permissions, "remember", args._isMaster).allowed, true);
  });

  it("표지가 없는 키의 도구 맥락은 바뀌지 않는다", () => {
    const args = applyTrustedToolContext({ name: "recall", arguments: {} }, session(["read", "write"]));
    assert.equal(args._keyId, KEY_ID);
    assert.deepEqual(args._groupKeyIds, [KEY_ID, "other-key"]);
  });

  it("allWorkspaces는 마스터 또는 표지 키만 쓴다", () => {
    assert.doesNotThrow(() => assertAllWorkspacesAuthorized({ allWorkspaces: true, _permissions: ["read", "master_scope"] }));
    assert.doesNotThrow(() => assertAllWorkspacesAuthorized({ allWorkspaces: true, _isMaster: true }));
    assert.throws(() => assertAllWorkspacesAuthorized({ allWorkspaces: true, _permissions: ["read"] }));
  });

  it("행 수준 보안 주체: 표지 키는 마스터 범위, 보통 키는 자기 키 범위다", () => {
    const kindOf = (s) => withSessionRowAuthorization(s, () => resolveRowAuthorization({ subject: "default", implicitSubject: true }));
    assert.equal(kindOf(session(["read", "master_scope"])).kind, "master");
    assert.deepEqual(kindOf(session(["read"])), { kind: "key", fallbackKeyId: KEY_ID });
    assert.equal(kindOf({ authenticated: true, keyId: null, permissions: null, isMaster: true }).kind, "master");
    assert.equal(kindOf({ authenticated: false, keyId: KEY_ID, permissions: ["read", "master_scope"] }).kind, "");
  });
});
