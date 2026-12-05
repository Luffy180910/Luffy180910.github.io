/* Video catalogue.
   src points at the 480p web copies in /assets/video/480p/; the 1080p
   masters stay in /assets/video/ and are not served by the page.
   Sources are a mix of landscape and portrait (phone-shot) video; the card
   layout handles both, so no per-clip ratio is needed here.

   Add a new clip: encode it into /assets/video/480p/, render a poster into
   /assets/video/poster/, then append an entry here. */
window.VIDEOS = [
  {
    title: '云中探花手',
    src: '/assets/video/480p/yunzhong-tanhuashou.mp4',
    poster: '/assets/video/poster/yunzhong-tanhuashou.jpg',
    dur: 25.7
  },
  {
    title: '五杀奇亚纳',
    src: '/assets/video/480p/五杀奇亚纳.mp4',
    poster: '/assets/video/poster/wusha-qiyana.jpg',
    dur: 83.6
  },
  {
    title: '健身区up',
    src: '/assets/video/480p/健身区up.mp4',
    poster: '/assets/video/poster/jianshenqu-up.jpg',
    dur: 31.5
  },
  {
    title: '拳师',
    src: '/assets/video/480p/拳师.mp4',
    poster: '/assets/video/poster/quanshi.jpg',
    dur: 18.8
  },
  {
    title: '教授的笑',
    src: '/assets/video/480p/教授的笑.mp4',
    poster: '/assets/video/poster/jiaoshou-de-xiao.jpg',
    dur: 26.9
  },
  {
    title: '板处劫',
    src: '/assets/video/480p/板处劫.mp4',
    poster: '/assets/video/poster/banchu-jie.jpg',
    dur: 18.6
  },
  {
    title: '板处大胃王',
    src: '/assets/video/480p/板处大胃王.mp4',
    poster: '/assets/video/poster/banchu-daweiwang.jpg',
    dur: 20.9
  },
  {
    title: '老年闪现躲队友大',
    src: '/assets/video/480p/老年闪现躲队友大.mp4',
    poster: '/assets/video/poster/laonian-shanxian.jpg',
    dur: 9.5
  },
  {
    title: '邓勇空手碎木板',
    src: '/assets/video/480p/邓勇空手碎木板.mp4',
    poster: '/assets/video/poster/dengyong-muban.jpg',
    dur: 50.5
  }
];
