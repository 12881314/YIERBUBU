#import <AppKit/AppKit.h>
#import <objc/runtime.h>
#include <stdbool.h>

extern void pet_dock_show(void);
extern void pet_dock_disable_pass_through(void);

@interface PetDockActions : NSObject
+ (void)showPet:(id)sender;
+ (void)disablePassThrough:(id)sender;
@end

@implementation PetDockActions
+ (void)showPet:(id)sender { pet_dock_show(); }
+ (void)disablePassThrough:(id)sender { pet_dock_disable_pass_through(); }
@end

// AppKit asks its existing application delegate for this menu on the main thread.
static NSMenu *petDockMenu(id delegate, SEL command, NSApplication *app) {
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@""];
    [menu addItemWithTitle:@"显示桌宠" action:@selector(showPet:) keyEquivalent:@""].target = PetDockActions.class;
    [menu addItemWithTitle:@"关闭鼠标穿透" action:@selector(disablePassThrough:) keyEquivalent:@""].target = PetDockActions.class;
    return menu;
}

bool install_pet_dock_menu(void) {
    id delegate = NSApp.delegate;
    if (!delegate || [delegate respondsToSelector:@selector(applicationDockMenu:)]) return false;
    return class_addMethod([delegate class], @selector(applicationDockMenu:), (IMP)petDockMenu, "@@:@");
}
