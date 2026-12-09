import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { authMode, isLiveOidc, SITE_HOME, postLogoutRedirectUri } from '../src/config/auth.js'

describe('preview auth', () => {
  it('does not enable live OIDC nor preview in node tests without the variable', () => {
    assert.equal(isLiveOidc(), false)
    assert.equal(authMode(), 'unconfigured')
  })

  it('logs out to the company site, not the console apex', () => {
    assert.equal(postLogoutRedirectUri(), SITE_HOME)
    assert.equal(postLogoutRedirectUri(), 'https://brenon.cloud/')
  })
})
