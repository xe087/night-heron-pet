// Compile with clang -bundle -fobjc-arc -framework AppKit -undefined dynamic_lookup
// -I <node/include/node> native/stage.m -o native/stage.node
#define NAPI_VERSION 8
#import <AppKit/AppKit.h>
#include <node_api.h>
#include <string.h>
static napi_value join(napi_env env, napi_callback_info info) {
  size_t argc=1, length=0;
  napi_value arg, result;
  void *bytes=NULL, *handle=NULL;
  napi_get_cb_info(env,info,&argc,&arg,NULL,NULL);
  BOOL joined=NO;
  if (@available(macOS 13.0,*)) {
    if (argc && napi_get_buffer_info(env,arg,&bytes,&length)==napi_ok && length==sizeof(handle)) {
      memcpy(&handle,bytes,length);
      // Match only windows owned by this process.
      for (NSWindow *w in NSApp.windows) {
        if ((__bridge void *)w.contentView != handle) continue;
        w.collectionBehavior = (w.collectionBehavior & ~(NSWindowCollectionBehaviorPrimary |
          NSWindowCollectionBehaviorAuxiliary)) | NSWindowCollectionBehaviorCanJoinAllApplications;
        joined=(w.collectionBehavior & NSWindowCollectionBehaviorCanJoinAllApplications)!=0;
        break;
      }
    }
  }
  napi_get_boolean(env,joined,&result);
  return result;
}
static napi_value leftDown(napi_env env,napi_callback_info info) {
  napi_value result;
  napi_get_boolean(env,([NSEvent pressedMouseButtons] & 1) != 0,&result);
  return result;
}
NAPI_MODULE_INIT() {
  napi_value fn;
  napi_create_function(env,"join",4,join,NULL,&fn);
  napi_value readButton;
  napi_create_function(env,"leftDown",8,leftDown,NULL,&readButton);
  napi_set_named_property(env,fn,"leftDown",readButton);
  return fn;
}
