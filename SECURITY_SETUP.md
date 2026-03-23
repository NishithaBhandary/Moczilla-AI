# Security Setup Guide

## ⚠️ CRITICAL: Your API Keys Are Exposed

Your `.env.local` file contains live API keys that are currently visible in this workspace. Follow these steps **immediately**:

## Immediate Actions Required

### 1. Rotate All API Keys

#### Google Generative AI
- Visit [Google AI Studio](https://aistudio.google.com/app/apikey)
- Delete the exposed key: [REDACTED]
- Generate a new API key
- Update `.env.local` with the new key

#### OpenAI
- Visit [OpenAI API Keys](https://platform.openai.com/api-keys)
- Revoke the exposed key: [REDACTED]
- Generate a new secret key
- Update `.env.local` with the new key

#### Firebase Admin SDK
- Visit [Firebase Console](https://console.firebase.google.com/)
- Navigate to: Project Settings > Service Accounts
- Delete the exposed service account or rotate credentials
- Generate a new private key
- Update `.env.local` with the new credentials

### 2. Verify Git Protection

Check that `.env.local` is in your `.gitignore`:

```bash
# From the project root
grep -q ".env.local" .gitignore && echo "✓ Protected" || echo "✗ NOT PROTECTED - Add it now!"
```

If not protected, add it immediately:

```bash
echo ".env.local" >> .gitignore
```

### 3. Check Git History

If `.env.local` was ever committed, your keys are in git history:

```bash
git log --all --full-history -- "*/.env.local"
```

If results appear, you **must**:
1. Rotate all keys immediately
2. Consider using `git filter-branch` or BFG Repo-Cleaner to remove sensitive data from history
3. Force-push cleaned history (⚠️ only if you control all clones)

### 4. Enable Google Cloud Text-to-Speech API

Your server logs show this error:
```
Google Cloud Text-to-Speech API has not been used in project... or it is disabled
```

To fix:
1. Visit [Google Cloud Console](https://console.cloud.google.com/)
2. Select your project: `mockzilla-59fc8`
3. Navigate to: APIs & Services > Library
4. Search for "Cloud Text-to-Speech API"
5. Click "Enable"

## Environment Variables Setup

### Required Variables

```bash
# Copy the example file
cp .env.local.example .env.local

# Edit with your actual values
# Use a secure editor, not a shared screen/stream
```

### Verification

After updating `.env.local`, verify your setup:

```bash
npm run dev
```

Check the console for:
- ✓ No "SERVICE_DISABLED" errors from Google TTS
- ✓ No 429/quota errors from OpenAI (unless you hit rate limits)
- ✓ Firebase connections successful

## Best Practices

### Development vs Production

1. **Separate Firebase projects** for dev/staging/prod
2. **Different API keys** for each environment
3. **Firestore rules** that prevent unauthorized access
4. **Billing alerts** set up in Google Cloud and OpenAI

### Key Rotation Schedule

- Rotate keys every 90 days
- Rotate immediately if:
  - A team member leaves
  - Keys are exposed in logs, screenshots, or recordings
  - Unusual API usage detected

### Monitoring

Set up alerts for:
- Unexpected API usage spikes
- 403/401 authentication errors
- Quota approaching limits
- Unusual geographic access patterns

## Troubleshooting

### "Google TTS returns 403"
- Enable the API in Google Cloud Console
- Verify the API key has Text-to-Speech permissions
- Check billing is enabled on the project

### "OpenAI returns 429"
- Check your usage limits at https://platform.openai.com/usage
- Add billing/payment method if on free tier
- Consider implementing rate limiting in your app

### Firebase Connection Errors
- Verify project ID matches in client and admin configs
- Check service account has Firestore permissions
- Ensure Firestore database is created in Firebase Console

## Additional Resources

- [Google Cloud Security Best Practices](https://cloud.google.com/security/best-practices)
- [OpenAI API Safety Best Practices](https://platform.openai.com/docs/guides/safety-best-practices)
- [Firebase Security Rules](https://firebase.google.com/docs/rules)
- [OWASP API Security Top 10](https://owasp.org/www-project-api-security/)
