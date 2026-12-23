// degrees: base, shoulder, elbow, wrist, roll, gripper. use = motors shown in green.
const all=[1,2,3,4,5,6]; const A=(pose,use,o={})=>({pose,use,...o}), G=pose=>({pose,ghost:true});
const home=[0,0,0,0,0,30];
module.exports={
 'rotate-one-motor':{arms:[A([0,-15,15,10,0,30],[1])],twist:'base'},
 'two-motors':{arms:[A([0,30,-15,15,0,30],[2,3]),G([0,-20,-20,15,0,30])]},
 'read-the-angle':{arms:[A([0,-10,10,0,0,30],[5])],twist:'wrist',cam:[1.05,.45,.62]},
 'slow-medium-fast':{arms:[A([30,0,20,10,0,30],[1]),G([-10,0,20,10,0,30]),G([-50,0,20,10,0,30])],cam:[.75,.8,.9]},
 'gripper':{arms:[A([0,-15,10,5,0,65],[6]),G([0,-15,10,5,0,0])]},
 'home-pose':{arms:[A([...home],all)]},
 'wave-hello':{arms:[A([0,-10,-30,-10,0,45],[5])],twist:'wrist',cam:[1.05,.45,.62]},
 'nod-and-shake':{arms:[A([0,-10,-5,45,0,25],[1,4]),G([0,-10,-5,-35,0,25])]},
 'reach-up-down':{arms:[A([0,10,-45,10,0,30],[2,3]),G([0,35,25,10,0,30])]},
 'save-a-pose':{arms:[A([0,25,-10,30,0,30],all),G([0,-35,10,20,0,30])]},
 'robot-dance':{arms:[A([0,10,-35,-15,0,55],all),G([0,-30,20,45,0,30]),G([0,45,0,-30,0,30])]},
 'draw-a-square':{arms:[A([0,0,5,-5,0,5],[1,2,3,4])],square:true,cam:[1.0,.42,.95]},
 'pick-and-place':{arms:[A([0,40,25,25,0,12],all,{solve:.01}),G([0,-10,10,70,0,22])],blocks:[{at:null}]},
 'feel-the-load':{arms:[A([0,-5,5,0,0,3],all)],weight:true},
 'copy-me':{arms:[A([0,-15,20,15,0,30],[1,2,3,4,6]),{kind:'leader',pose:[0,-15,20,15,0,15],at:[-.46,0,0],color:0xbfe0c9}]},
 'waypoints':{arms:[A([0,27,8,10,0,30],all),G([0,-25,-5,10,0,30]),G([0,25,-55,10,0,30])],path:[1,2,0]},
};
