#include <Security/Security.h>
#include <string.h>
// Test-only legacy SPI. SecKeychainAddGenericPassword and SecItemAdd can
// redirect a failed explicit write to defaultKeychainUI. Never use them here.
extern OSStatus SecKeychainItemCreateNew(SecItemClass, OSType, UInt32, const void*, SecKeychainItemRef*);
extern OSStatus SecKeychainItemSetAttribute(SecKeychainItemRef, SecKeychainAttribute*);
extern OSStatus SecKeychainItemAddNoUI(SecKeychainRef, SecKeychainItemRef);
OSStatus fixtureAdd(SecKeychainRef kc, const char *svc, const char *acct, const void *bytes, UInt32 len) {
    if (!kc || !svc || !acct || !bytes || !len) return errSecParam;
    SecKeychainItemRef item = NULL;
    OSStatus rc = SecKeychainItemCreateNew(kSecGenericPasswordItemClass,0,len,bytes,&item);
    if (rc || !item) return errSecParam;
    SecKeychainAttribute service = {kSecServiceItemAttr,(UInt32)strlen(svc),(void*)svc};
    SecKeychainAttribute account = {kSecAccountItemAttr,(UInt32)strlen(acct),(void*)acct};
    if (!(rc = SecKeychainItemSetAttribute(item,&service)) &&
        !(rc = SecKeychainItemSetAttribute(item,&account)))
        rc = SecKeychainItemAddNoUI(kc,item);
    CFRelease(item);
    return rc;
}
